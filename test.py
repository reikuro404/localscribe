"""Server check: real ffmpeg, Groq faked. Run: python test.py"""
import io, json, subprocess, tempfile, threading, urllib.error, urllib.request, zipfile
from pathlib import Path
import app

app.PORT, app.CHUNK = 8767, 2
app.api = lambda path, body, ctype: (
    {"segments": [{"start": 0.0, "end": 1.0, "text": " hi "}]} if "audio" in path
    else {"choices": [{"message": {"content": "ok"}}]})
server = app.ThreadingHTTPServer(("127.0.0.1", app.PORT), app.Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()


def call(path, data=None, headers={"X-App": "1"}):
    return urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{app.PORT}{path}", data, headers)).read()


def status(*args):
    try:
        call(*args)
        return 200
    except urllib.error.HTTPError as e:
        return e.code


for path in app.FILES:
    assert call(path), path
with tempfile.TemporaryDirectory() as tmp:
    wav = Path(tmp) / "t.wav"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=duration=5", str(wav)], check=True)
    out = json.loads(call("/transcribe?lang=en", wav.read_bytes()))
assert [s["start"] for s in out["segments"]] == [0, 2, 4] and out["segments"][0]["text"] == "hi"
assert json.loads(call("/ai", json.dumps({"task": "summary", "text": "a\n" * 9000}).encode()))["text"] == "ok"
files = [{"name": "a?.txt", "text": "x"}, {"name": "a.txt", "text": "y"}]
assert zipfile.ZipFile(io.BytesIO(call("/zip", json.dumps({"files": files}).encode()))).namelist() == ["a.txt", "a (2).txt"]
assert status("/ai", b"{}", {}) == 403  # no app header: another website
assert status("/", None, {"Host": "evil.example"}) == 404
assert status("/../app.py") == 404
assert status("/transcribe?url=file:///c:/x", b"") == 400


def offline(*args):
    raise urllib.error.URLError("getaddrinfo failed")


app.api = offline
try:
    call("/ai", json.dumps({"task": "summary", "text": "a"}).encode())
except urllib.error.HTTPError as e:
    assert "Check your connection" in json.load(e)["error"]
else:
    raise AssertionError("offline request succeeded")
call("/quit", b"")  # the server stops itself
print("ALL OK")
