from pathlib import Path

from backend.app.agents.classifier import TaskClassifier
from backend.app.agents.controller import agent_controller
from backend.scripts.eval_metrics import evaluate_router, evaluate_router_held_out


def test_router_30_questions_accuracy_at_least_90_pct():
    result = evaluate_router()
    assert result["total_questions"] == 30
    assert result["accuracy"] >= 0.90, f"Router accuracy too low: {result['accuracy_pct']}%"


def test_router_held_out_15_questions_accuracy_at_least_90_pct():
    result = evaluate_router_held_out()
    assert result["total_questions"] == 15
    assert result["accuracy"] >= 0.90, f"Held-out router accuracy too low: {result['accuracy_pct']}%"


def test_classifier_returns_unsupported_for_out_of_scope_queries():
    assert TaskClassifier.classify("Write a poem about cats.", has_primary=True, has_secondary=False) == "UNSUPPORTED"
    assert TaskClassifier.classify("What is the capital of France?", has_primary=True, has_secondary=False) == "UNSUPPORTED"
    assert TaskClassifier.classify("How do I bake a chocolate cake?", has_primary=True, has_secondary=True) == "UNSUPPORTED"


def test_agent_controller_returns_refusal_message(tmp_path: Path):
    dummy_img = tmp_path / "tile.png"
    dummy_img.write_bytes(b"fake-image-bytes")

    res = agent_controller.process_query(
        query="Write a poem about cats.",
        primary_image_path=str(dummy_img),
    )
    assert res["task_type"] == "UNSUPPORTED"
    assert "only answer questions about satellite imagery" in res["natural_language_answer"].lower()
    assert res["execution_summary"]["tools_invoked"] == []
