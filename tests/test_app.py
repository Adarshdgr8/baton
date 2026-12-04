import pytest

AppTest = pytest.importorskip("streamlit.testing.v1").AppTest


def test_app_renders_without_key(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    at = AppTest.from_file("../app/streamlit_app.py", default_timeout=30).run()
    assert not at.exception
    at.sidebar.text_input[0].set_value("Demo Ltd").run()
    assert not at.exception
    assert any("clean bill" in m.value for m in at.markdown)
