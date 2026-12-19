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

        if task_type == "UNSUPPORTED":
            elapsed_time = round(time.time() - start_time, 3)
            refusal_msg = (
                "I can only answer questions about satellite imagery: "
                "land cover, water, buildings, vegetation and change over time."
            )
            return {
                "task_type": "UNSUPPORTED",
                "natural_language_answer": refusal_msg,
                "confidence": 0.0,
                "confidence_label": "Out of Scope",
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
