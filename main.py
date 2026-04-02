"""
TSE Mini Service — Entry Point
Run: uvicorn main:app --reload --port 8000
"""
from api import create_app

app = create_app()
