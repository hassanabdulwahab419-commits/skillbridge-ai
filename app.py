"""Entry point. Local: `python app.py`.  Hosting (WSGI): `from app import app`."""
import os

from skillbridge import create_app

app = create_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "5000")), debug=os.environ.get("FLASK_DEBUG") == "1")
