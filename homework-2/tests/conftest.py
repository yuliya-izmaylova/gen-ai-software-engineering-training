from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def client():
    with TestClient(create_app()) as c:  # fresh in-memory store per test
        yield c


@pytest.fixture
def payload():
    def make(**overrides):
        data = {
            "customer_id": "CUST-1",
            "customer_email": "jane.doe@example.com",
            "customer_name": "Jane Doe",
            "subject": "Cannot see my invoices",
            "description": "The invoices page is empty since yesterday, please check.",
        }
        data.update(overrides)
        return data

    return make


@pytest.fixture
def fixture_bytes():
    def read(name):
        return (FIXTURES / name).read_bytes()

    return read


@pytest.fixture
def do_import(client):
    def run(name, data, params=None, **form):
        return client.post("/tickets/import", files={"file": (name, data)}, data=form or None, params=params)

    return run
