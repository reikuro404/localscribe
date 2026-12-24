"""Makes release/LocalScribe-Windows.zip. Needs: pip install pyinstaller numpy sherpa-onnx, plus ffmpeg and yt-dlp."""
import shutil, subprocess, sys, tempfile
from pathlib import Path

here = Path(__file__).parent
ffmpeg = Path(shutil.which("ffmpeg") or sys.exit("ffmpeg is not installed"))
scoop = Path.home() / "scoop/apps/yt-dlp/current/yt-dlp.exe"
ytdlp = scoop if scoop.exists() else Path(shutil.which("yt-dlp") or sys.exit("yt-dlp is not installed"))
if ytdlp.stat().st_size < 1_000_000:
    sys.exit(f"{ytdlp} is only a launcher. Put the real yt-dlp.exe first on PATH.")
version = subprocess.run([str(ffmpeg), "-version"], capture_output=True, text=True).stdout.split()[2].split("-")[0]

with tempfile.TemporaryDirectory() as tmp:
    subprocess.run([sys.executable, "-m", "PyInstaller", "--noconfirm", "--noconsole", "--log-level", "WARN", "--name", "LocalScribe",
                    "--icon", str(here / "web/icon.ico"), "--distpath", f"{tmp}/dist", "--workpath", f"{tmp}/work",
                    "--specpath", tmp, "--add-data", f"{here / 'web'}:web", "--add-binary", f"{ffmpeg}:.",
                    "--add-binary", f"{ytdlp}:.", "--collect-all", "sherpa_onnx", str(here / "app.py")], check=True)
    app = Path(tmp) / "dist/LocalScribe"
    shutil.copy(here / "install.bat", app)
    shutil.copy(ffmpeg.parent.parent / "LICENSE", app / "FFMPEG-LICENSE.txt")
    (app / "THIRD-PARTY.txt").write_text(f"""LocalScribe includes these programs, each under its own licence.

FFmpeg {version} from https://www.gyan.dev/ffmpeg/builds/ (GPL version 3, see FFMPEG-LICENSE.txt)
Source code: https://github.com/FFmpeg/FFmpeg/tree/n{version}
yt-dlp: https://github.com/yt-dlp/yt-dlp
sherpa-onnx: https://github.com/k2-fsa/sherpa-onnx (Apache-2.0)
Python: https://www.python.org (PSF licence)
""", encoding="utf-8")
    shutil.make_archive(str(here / "release/LocalScribe-Windows"), "zip", f"{tmp}/dist", "LocalScribe")
print("Built release/LocalScribe-Windows.zip")
