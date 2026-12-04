"""Gemini provider over the public REST API (no SDK dependency).

The key is read from GEMINI_API_KEY at runtime only. The model comes from BATON_LLM_MODEL;
if unset, the provider lists the models available to the key and picks the newest Flash
model that supports generateContent, so no model name is hard-coded.
"""
from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request
from typing import Optional

from .provider import Candidate, CandidateList, LLMProvider, build_prompt

BASE = "https://generativelanguage.googleapis.com/v1beta"


class GeminiError(RuntimeError):
    pass


def _request(url: str, key: str, body: Optional[dict] = None, timeout: float = 120.0) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method="POST" if body is not None else "GET",
                                 headers={"x-goog-api-key": key, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:  # surface the API message, never the key
        raise GeminiError(f"HTTP {e.code}: {e.read().decode(errors='replace')[:500]}") from None


def _version_key(name: str) -> tuple:
    nums = [float(x) for x in re.findall(r"(\d+(?:\.\d+)?)", name)]
    return (0 if "preview" in name or "exp" in name else 1, nums)


def pick_model(key: str) -> str:
    listing = _request(f"{BASE}/models?pageSize=200", key)
    names = [m["name"].split("/", 1)[-1] for m in listing.get("models", [])
             if "generateContent" in m.get("supportedGenerationMethods", [])]
    flash = [n for n in names if "flash" in n and "lite" not in n and "image" not in n and "tts" not in n
             and "live" not in n and "audio" not in n]
    if not flash:
        raise GeminiError("No Flash model with generateContent is available to this key; set BATON_LLM_MODEL.")
    return sorted(flash, key=_version_key)[-1]


class GeminiProvider(LLMProvider):
    name = "gemini"

    def __init__(self, model: Optional[str] = None, retries: int = 3, timeout: float = 120.0) -> None:
        self.key = os.environ.get("GEMINI_API_KEY")
        if not self.key:
            raise GeminiError("GEMINI_API_KEY is not set. Put it in a local .env file, never in code.")
        self.model = model or os.environ.get("BATON_LLM_MODEL") or pick_model(self.key)
        self.retries, self.timeout = retries, timeout
        self.price_in = float(os.environ.get("BATON_PRICE_IN_PER_M", "0"))
        self.price_out = float(os.environ.get("BATON_PRICE_OUT_PER_M", "0"))
        super().__init__()

    def _body(self, prompt: str, schema: dict, style: str) -> dict:
        gen = ({"responseMimeType": "application/json", "responseJsonSchema": schema} if style == "json_schema"
               else {"responseFormat": {"text": {"mimeType": "APPLICATION_JSON", "schema": schema}}})
        return {"contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0, **gen}}

    def propose(self, source_text, indicators, source_kind):
        prompt = build_prompt(source_text, indicators, source_kind)
        schema = CandidateList.model_json_schema()
        url = f"{BASE}/models/{self.model}:generateContent"
        last = None
        style = "json_schema"
        for attempt in range(self.retries):
            try:
                self.log.calls += 1
                resp = _request(url, self.key, self._body(prompt, schema, style), self.timeout)
                usage = resp.get("usageMetadata", {})
                pin, pout = usage.get("promptTokenCount", 0), usage.get("candidatesTokenCount", 0)
                self.log.prompt_tokens += pin
                self.log.output_tokens += pout
                self.log.cost_usd += (pin * self.price_in + pout * self.price_out) / 1e6
                text = "".join(p.get("text", "") for p in resp["candidates"][0]["content"]["parts"])
                return CandidateList.model_validate_json(text).candidates
            except (GeminiError, KeyError, IndexError, ValueError) as e:
                last = e
                self.log.errors.append(f"attempt {attempt + 1}: {str(e)[:200]}")
                if "HTTP 400" in str(e):
                    style = "response_format" if style == "json_schema" else "json_schema"
                else:
                    time.sleep(min(2 ** attempt, 20))
        raise GeminiError(f"Extraction failed after {self.retries} attempts: {last}")
