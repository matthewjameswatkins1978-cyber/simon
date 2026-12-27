"""Local-only launcher. Python 3 standard library, no installation or network fetching."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
import threading, webbrowser
root = Path(__file__).resolve().parent
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(root)))
url = "http://127.0.0.1:%d/" % server.server_port
print("POST / Resonator —", url, "\nPress Ctrl+C to stop.", flush=True)
threading.Timer(.5, lambda: webbrowser.open(url)).start()
try: server.serve_forever()
except KeyboardInterrupt: pass
finally: server.server_close()
