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
    assert TaskClassifier.classify("what is the weather tomorrow", has_primary=True, has_secondary=False) == "UNSUPPORTED"
    assert TaskClassifier.classify("who is the prime minister", has_primary=True, has_secondary=False) == "UNSUPPORTED"
    assert TaskClassifier.classify("how many people live here", has_primary=True, has_secondary=False) == "UNSUPPORTED"
    assert TaskClassifier.classify("predict next year's rainfall", has_primary=True, has_secondary=False) == "UNSUPPORTED"


def test_classifier_handles_typos_and_transliteration():
    assert TaskClassifier.classify("wher are the bildings?", has_primary=True, has_secondary=False) == "OBJECT_LOCALIZATION"
    assert TaskClassifier.classify("neeru entha undi ee photo lo?", has_primary=True, has_secondary=False) == "VISUAL_QUESTION_ANSWERING"
    assert TaskClassifier.classify("paani kitna hai is image mein?", has_primary=True, has_secondary=False) == "VISUAL_QUESTION_ANSWERING"
    assert TaskClassifier.classify("paani kitna hai", has_primary=True, has_secondary=False) == "VISUAL_QUESTION_ANSWERING"
    assert TaskClassifier.classify("Identify water bodies", has_primary=True, has_secondary=False) == "OBJECT_LOCALIZATION"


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


def test_two_images_route_by_question_intent(tmp_path: Path):
    import cv2, numpy as np
    img_a = tmp_path / "a.png"
    img_b = tmp_path / "b.png"
    arr = np.full((64, 64, 3), [40, 120, 40], dtype=np.uint8)
    cv2.imwrite(str(img_a), cv2.cvtColor(arr, cv2.COLOR_RGB2BGR))
    cv2.imwrite(str(img_b), cv2.cvtColor(arr, cv2.COLOR_RGB2BGR))

    # Two images + vegetation question -> VQA on primary image only
    vqa_res = agent_controller.process_query(
        query="how much vegetation is there?",
        primary_image_path=str(img_a),
        secondary_image_path=str(img_b),
    )
    assert vqa_res["task_type"] == "VISUAL_QUESTION_ANSWERING"
    assert "primary image" in vqa_res["natural_language_answer"].lower()
    assert vqa_res["statistics"].get("analyzed_image") == "Primary image"

    # Two images + change question -> ChangeDetectionAnalyzer
    cd_res = agent_controller.process_query(
        query="what changed?",
        primary_image_path=str(img_a),
        secondary_image_path=str(img_b),
    )
    assert cd_res["task_type"] == "CHANGE_DETECTION"

    # Two images + disaster question -> ChangeDetectionAnalyzer
    flood_pair_res = agent_controller.process_query(
        query="is this a flood?",
        primary_image_path=str(img_a),
        secondary_image_path=str(img_b),
    )
    assert flood_pair_res["task_type"] == "CHANGE_DETECTION"

    # One image + disaster question -> clear before/after guidance + Identify water bodies chip
    flood_single_res = agent_controller.process_query(
        query="is this a flood?",
        primary_image_path=str(img_a),
    )
    assert "before-and-after" in flood_single_res["natural_language_answer"].lower()
    assert flood_single_res["provenance"].get("suggested_chip") == "Identify water bodies"
