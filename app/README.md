# Baton analyst app

```bash
pip install -e ".[app]"
cp .env.example .env    # paste GEMINI_API_KEY here, never in code
streamlit run app/streamlit_app.py
```

The flow is: add a filing, extract and verify quotes, accept or reject each one with its value, then read the report. Without a key the app runs on the offline mock extractor. For Streamlit Community Cloud, put the key in the app's secrets as `GEMINI_API_KEY`.
