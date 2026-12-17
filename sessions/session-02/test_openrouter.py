import json
from urllib.request import Request, urlopen

def call_openrouter(prompt, api_key):
    data = json.dumps({"model": "google/gemini-3.5-flash-lite", "messages": [{"role": "user", "content": prompt}], "max_tokens": 32}).encode("utf-8")
    request = Request("https://openrouter.ai/api/v1/chat/completions", data=data, headers={"Authorization": "Bearer " + api_key, "Content-Type": "application/json"}, method="POST")
    with urlopen(request, timeout=30) as response: return json.load(response)["choices"][0]["message"]["content"]