import re
import time
from typing import Dict, Any, Optional
from pathlib import Path

from backend.app.agents.classifier import TaskClassifier
from backend.app.analysis.base import tool_registry
# Ensure all analyzers are registered
import backend.app.analysis.single_image
import backend.app.analysis.change_detection
import backend.app.analysis.optical_sar
import backend.app.analysis.cross_sensor
import backend.app.analysis.localization
import backend.app.analysis.vqa

def _detect_language(query: str, parameters: Optional[Dict[str, Any]] = None) -> str:
    """Detect query language from script (hi/te) or explicit parameters['language']."""
    if parameters and parameters.get("language") in ("hi", "te", "en"):
        return parameters["language"]
    text = query or ""
    if re.search(r"[\u0900-\u097F]", text):
        return "hi"
    if re.search(r"[\u0C00-\u0C7F]", text):
        return "te"
    return "en"


def _localize_result(result: Dict[str, Any], task_type: str, lang: str) -> None:
    """Localize answer text and confidence label to Hindi or Telugu using exact computed stats."""
    if lang not in ("hi", "te"):
        return
    stats = result.get("statistics") or {}
    changed_pct = stats.get("changed_area_percentage")
    if changed_pct is None:
        changed_pct = stats.get("change_percentage")
    veg_loss = stats.get("vegetation_loss_pct")
    veg_gain = stats.get("vegetation_gain_pct")
    urban_pct = stats.get("urban_expansion_pct") or stats.get("built_up_change_pct")
    water_pct = stats.get("water_percentage") or stats.get("water_area_pct")
    clusters = stats.get("major_change_clusters") or stats.get("num_regions")
    conf = result.get("confidence")
    conf_pct = f"{int(round(conf * 100))}%" if isinstance(conf, (int, float)) else ""

    if lang == "hi":
        if task_type == "CHANGE_DETECTION":
            parts = []
            if changed_pct is not None:
                parts.append(f"दोनों उपग्रह छवियों की तुलना में लगभग {changed_pct}% क्षेत्र में परिवर्तन पाया गया।")
            else:
                parts.append("दोनों उपग्रह छवियों का परिवर्तन विश्लेषण पूरा हुआ।")
            if urban_pct is not None:
                parts.append(f"शहरी / संरचनात्मक परिवर्तन: {urban_pct}%।")
            if veg_loss is not None:
                parts.append(f"वनस्पति में कमी: {veg_loss}%।")
            if veg_gain is not None:
                parts.append(f"वनस्पति में वृद्धि: {veg_gain}%।")
            if clusters is not None:
                parts.append(f"कुल प्रमुख परिवर्तन समूह: {clusters}।")
            if conf_pct:
                parts.append(f"विश्वसनीयता: {conf_pct}।")
            result["natural_language_answer"] = " ".join(parts)
            result["confidence_label"] = "उच्च विश्वसनीयता (गणितीय संकेत और संरचनात्मक सत्यापन)"
        elif task_type == "OBJECT_LOCALIZATION":
            parts = ["छवि में लक्षित क्षेत्रों की पहचान पूरी हुई।"]
            if water_pct is not None:
                parts.append(f"जल क्षेत्र अनुपात: {water_pct}%।")
            if clusters is not None:
                parts.append(f"चिह्नित क्षेत्र: {clusters}।")
            if conf_pct:
                parts.append(f"विश्वसनीयता: {conf_pct}।")
            result["natural_language_answer"] = " ".join(parts)
            result["confidence_label"] = "उच्च विश्वसनीयता (स्थानिक पहचान)"
        elif task_type == "OPTICAL_SAR_ANALYSIS" or task_type == "CROSS_SENSOR":
            result["natural_language_answer"] = (
                f"ऑप्टिकल और एसएआर रडार छवियों का संयुक्त विश्लेषण पूरा हुआ। "
                f"{f'विश्वसनीयता: {conf_pct}।' if conf_pct else ''}"
            ).strip()
            result["confidence_label"] = "उच्च विश्वसनीयता (ऑप्टिकल + एसएआर संलयन)"
        else:
            parts = ["उपग्रह छवि का विश्लेषण पूरा हुआ।"]
            if water_pct is not None:
                parts.append(f"जल क्षेत्र: {water_pct}%।")
            if conf_pct:
                parts.append(f"विश्वसनीयता: {conf_pct}।")
            result["natural_language_answer"] = " ".join(parts)
            result["confidence_label"] = "उच्च विश्वसनीयता (स्पेक्ट्रल विश्लेषण)"
        result["key_findings"] = [result["natural_language_answer"]]
    elif lang == "te":
        if task_type == "CHANGE_DETECTION":
            parts = []
            if changed_pct is not None:
                parts.append(f"రెండు ఉపగ్రహ చిత్రాల పోలికలో సుమారు {changed_pct}% ప్రాంతంలో మార్పు గుర్తించబడింది.")
            else:
                parts.append("రెండు ఉపగ్రహ చిత్రాల మార్పు విశ్లేషణ పూర్తయింది.")
            if urban_pct is not None:
                parts.append(f"పట్టణ / నిర్మాణ మార్పు: {urban_pct}%.")
            if veg_loss is not None:
                parts.append(f"వృక్షసంపద తగ్గుదల: {veg_loss}%.")
            if veg_gain is not None:
                parts.append(f"వృక్షసంపద పెరుగుదల: {veg_gain}%.")
            if clusters is not None:
                parts.append(f"ప్రధాన మార్పు సమూహాలు: {clusters}.")
            if conf_pct:
                parts.append(f"విశ్వసనీయత: {conf_pct}.")
            result["natural_language_answer"] = " ".join(parts)
            result["confidence_label"] = "అధిక విశ్వసనీయత (గణిత సంకేతం మరియు నిర్మాణ ధృవీకరణ)"
        elif task_type == "OBJECT_LOCALIZATION":
            parts = ["చిత్రంలో లక్ష్య ప్రాంతాల గుర్తింపు పూర్తయింది."]
            if water_pct is not None:
                parts.append(f"నీటి ప్రాంత శాతం: {water_pct}%.")
            if clusters is not None:
                parts.append(f"గుర్తించిన ప్రాంతాలు: {clusters}.")
            if conf_pct:
                parts.append(f"విశ్వసనీయత: {conf_pct}.")
            result["natural_language_answer"] = " ".join(parts)
            result["confidence_label"] = "అధిక విశ్వసనీయత (స్థానిక గుర్తింపు)"
        elif task_type == "OPTICAL_SAR_ANALYSIS" or task_type == "CROSS_SENSOR":
            result["natural_language_answer"] = (
                f"ఆప్టికల్ మరియు ఎస్ఏఆర్ రాడార్ చిత్రాల ఉమ్మడి విశ్లేషణ పూర్తయింది. "
                f"{f'విశ్వసనీయత: {conf_pct}.' if conf_pct else ''}"
            ).strip()
            result["confidence_label"] = "అధిక విశ్వసనీయత (ఆప్టికల్ + ఎస్ఏఆర్ సమ్మేళనం)"
        else:
            parts = ["ఉపగ్రహ చిత్ర విశ్లేషణ పూర్తయింది."]
            if water_pct is not None:
                parts.append(f"నీటి ప్రాంతం: {water_pct}%.")
            if conf_pct:
                parts.append(f"విశ్వసనీయత: {conf_pct}.")
            result["natural_language_answer"] = " ".join(parts)
            result["confidence_label"] = "అధిక విశ్వసనీయత (స్పెక్ట్రల్ విశ్లేషణ)"
        result["key_findings"] = [result["natural_language_answer"]]


class AgentController:
    """
    Central Agent Controller orchestrating query parsing, task routing,
    input validation, tool execution, and explainable telemetry generation.
    """

    def __init__(self):
        self.classifier = TaskClassifier()

    def process_query(
        self,
        query: str,
        primary_image_path: str,
        secondary_image_path: Optional[str] = None,
        secondary_modality: Optional[str] = None,
        task_override: Optional[str] = None,
        parameters: Optional[Dict[str, Any]] = None,
        primary_raster_path: Optional[str] = None,
        primary_band_names: Optional[list] = None,
        secondary_raster_path: Optional[str] = None,
        secondary_band_names: Optional[list] = None,
        primary_gsd_m: Optional[float] = None,
    ) -> Dict[str, Any]:
        start_time = time.time()

        has_primary = bool(primary_image_path and Path(primary_image_path).exists())
        has_secondary = bool(secondary_image_path and Path(secondary_image_path).exists())

        if not has_primary:
            raise ValueError("A valid primary satellite image must be provided.")

        # 1. Classify Task
        task_type = self.classifier.classify(
            query=query,
            has_primary=has_primary,
            has_secondary=has_secondary,
            secondary_modality=secondary_modality,
            task_override=task_override
        )

        lang = _detect_language(query, parameters)

        if task_type == "UNSUPPORTED":
            elapsed_time = round(time.time() - start_time, 3)
            if lang == "hi":
                refusal_msg = (
                    "मैं केवल उपग्रह छवियों से जुड़े प्रश्नों का उत्तर दे सकता हूँ: "
                    "भूमि आवरण, जल, इमारतें, वनस्पति और समय के साथ बदलाव।"
                )
                conf_label = "दायरे से बाहर"
            elif lang == "te":
                refusal_msg = (
                    "నేను కేవలం ఉపగ్రహ చిత్రాలకు సంబంధించిన ప్రశ్నలకు మాత్రమే సమాధానం ఇవ్వగలను: "
                    "భూ కవచం, నీరు, భవనాలు, వృక్షసంపద మరియు కాలక్రమేణా మార్పులు."
                )
                conf_label = "పరిధికి వెలుపల"
            else:
                refusal_msg = (
                    "I can only answer questions about satellite imagery: "
                    "land cover, water, buildings, vegetation and change over time."
                )
                conf_label = "Out of Scope"
            return {
                "task_type": "UNSUPPORTED",
                "natural_language_answer": refusal_msg,
                "confidence": 0.0,
                "confidence_label": conf_label,
                "confidence_rationale": "The query does not pertain to satellite or remote-sensing imagery analysis.",
                "is_baseline": True,
                "key_findings": [
                    "Query classified as out-of-scope for remote-sensing analysis.",
                    "Supported domains: land cover, water bodies, buildings, vegetation, SAR fusion, and temporal change.",
                ],
                "visual_evidences": [],
                "bounding_boxes": [],
                "statistics": {},
                "provenance": {
                    "router": "TaskClassifier",
                    "decision": "UNSUPPORTED",
                    "tools_invoked": [],
                },
                "execution_summary": {
                    "task": "UNSUPPORTED",
                    "tools_invoked": [],
                    "parameters": {
                        "user_query": query,
                        "has_secondary": has_secondary,
                        "input_parameters": parameters or {},
                    },
                    "execution_time_seconds": elapsed_time,
                    "is_demo_mode": True,
                    "hardware_accelerator": "CPU (Rule Router)",
                },
            }

        # 2. Single-image disaster/event check: require before+after pair for flood/landslide confirmation
        q_lower = (query or "").lower()
        is_single_event_question = (
            not has_secondary
            and not task_override
            and any(k in q_lower for k in ("is this a flood", "is this flood", "landslide", "debris", "mudflow", "disaster", "damage", "what happened"))
        )
        if is_single_event_question:
            elapsed_time = round(time.time() - start_time, 3)
            msg = (
                "Assessing a flood, landslide, or disaster event requires a before-and-after image pair. "
                "Please upload both before (T1) and after (T2) images, or click 'Identify water bodies' to inspect surface water on this single image."
            )
            return {
                "task_type": "VISUAL_QUESTION_ANSWERING",
                "natural_language_answer": msg,
                "confidence": 0.0,
                "confidence_label": "Before/After Pair Required",
                "confidence_rationale": "Event/disaster attribution requires bi-temporal comparison (T1 before and T2 after).",
                "is_baseline": True,
                "key_findings": [
                    "Only one image is loaded; bi-temporal before/after pair is required to evaluate a flood or landslide event.",
                    "Suggested single-image action: Identify water bodies.",
                ],
                "visual_evidences": [],
                "bounding_boxes": [],
                "statistics": {"requires_pair": True},
                "provenance": {
                    "router": "TaskClassifier",
                    "decision": "SINGLE_IMAGE_EVENT_GUIDANCE",
                    "suggested_chip": "Identify water bodies",
                    "tools_invoked": [],
                },
                "execution_summary": {
                    "task": "VISUAL_QUESTION_ANSWERING",
                    "tools_invoked": [],
                    "parameters": {
                        "user_query": query,
                        "has_secondary": False,
                        "suggested_chip": "Identify water bodies",
                        "input_parameters": parameters or {},
                    },
                    "execution_time_seconds": elapsed_time,
                    "is_demo_mode": True,
                    "hardware_accelerator": "CPU (Rule Router)",
                },
            }

        # 3. Input & Modality Validation
        if task_type in ["CHANGE_DETECTION", "OPTICAL_SAR_ANALYSIS", "CROSS_SENSOR"] and not has_secondary:
            # If user requested change detection or optical-SAR without a second image, fallback gracefully
            if "change" in (query or "").lower():
                task_type = "SINGLE_IMAGE_ANALYSIS"
            else:
                task_type = "VISUAL_QUESTION_ANSWERING"
        elif task_type == "OPTICAL_SAR_ANALYSIS" and primary_raster_path and secondary_raster_path:
            # Use georeferenced CrossSensorAnalyzer when both assets have GeoTIFF raster_path
            task_type = "CROSS_SENSOR"

        # 3. Resolve Tool from Registry
        tool = tool_registry.get_tool_for_task(task_type)
        if not tool:
            # Fallback to single image analyzer
            tool = tool_registry.get_tool_for_task("SINGLE_IMAGE_ANALYSIS")
            task_type = "SINGLE_IMAGE_ANALYSIS"

        # 4. Prepare Inputs
        inputs = {
            "primary_image_path": primary_image_path,
            "secondary_image_path": secondary_image_path,
            "user_query": query,
            "secondary_modality": secondary_modality,
            "raster_path": primary_raster_path,
            "band_names": primary_band_names,
            "secondary_raster_path": secondary_raster_path,
            "secondary_band_names": secondary_band_names,
            "gsd_m": primary_gsd_m,
        }

        # 5. Execute Tool Pipeline
        result = tool.execute(inputs=inputs, parameters=parameters or {})
        elapsed_time = round(time.time() - start_time, 3)

        used_primary_only = bool(
            has_secondary and task_type in ("SINGLE_IMAGE_ANALYSIS", "OBJECT_LOCALIZATION", "VISUAL_QUESTION_ANSWERING")
        )
        if used_primary_only:
            ans = result.get("natural_language_answer", "")
            if ans and "primary image" not in ans.lower():
                result["natural_language_answer"] = f"Primary image: {ans}"
            result.setdefault("statistics", {})["analyzed_image"] = "Primary image"
            result.setdefault("provenance", {})["used_primary_only"] = True

        # Localize final answer to Hindi or Telugu if the prompt was in that language
        _localize_result(result, task_type, lang)

        # 6. Format Execution Summary
        execution_summary = {
            "task": task_type,
            "tools_invoked": result.get("tools_invoked", [tool.name]),
            "parameters": {
                "user_query": query,
                "has_secondary": has_secondary,
                "used_primary_only": used_primary_only,
                "input_parameters": parameters or {}
            },
            "execution_time_seconds": elapsed_time,
            "is_demo_mode": result.get("is_baseline", True),
            "hardware_accelerator": "CPU (NumPy/OpenCV Engine)"
        }

        result["task_type"] = task_type
        result["execution_summary"] = execution_summary

        return result

agent_controller = AgentController()
