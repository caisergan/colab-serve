#!/usr/bin/env python3
"""
colab-serve Web Dashboard & Transparent Live-Stream Tap Proxy.

Stdlib-only (Python 3.9+) local server providing:
  1. Static React/Tailwind/shadcn UI (web/dist) on 127.0.0.1:18101
  2. Control Plane REST API + live SSE event stream (/api/events)
  3. Zero-buffering HTTP/SSE transparent tap proxy so real agent streams
     (pi, Claude Code, Codex, OpenCode, curl) AND multi-stream bursts appear
     live in the Streams Wall with per-stream tok/s, peak, tokens, and reasoning.
  4. Full 1:1 settings/presets editor synced with ~/.config/colab-serve/settings.json.
"""

from __future__ import annotations

import argparse
import collections
import concurrent.futures
import http.client
import http.server
import json
import mimetypes
import os
import queue
import random
import re
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import webbrowser
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


SCRIPT_DIR = Path(__file__).resolve().parent.parent
WEB_DIST_DIR = SCRIPT_DIR / "web" / "dist"
DEFAULT_CONFIG_PATH = Path(
    os.environ.get(
        "COLAB_SERVE_CONFIG",
        str(Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "colab-serve" / "settings.json"),
    )
)

ANSI_ESCAPE_RE = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]|\r")

BURST_PROMPTS = [
    "Write a concise technical overview of NVIDIA Blackwell RTX PRO 6000 architecture, FP4 Tensor Cores, and memory bandwidth advantages for Mixture-of-Experts LLM inference.",
    "Write a vivid sci-fi micro-story about a night-shift cooling engineer in an underground liquid-cooled data center at 3 a.m. discovering an anomalous thermal signature.",
    "Write a clear explanation of KV cache memory footprint math for GQA and MLA architectures, with exact formulas and a concrete 128K context example.",
    "Write a short narrative about a tiny silicon chip learning how speculative decoding lets it predict eight tokens ahead while verifying them in parallel.",
    "Write practical debugging notes for diagnosing stalled continuous-batching LLM inference requests: queue waits, preemption, and chunked prefill bottlenecks.",
    "Write a humorous essay on classic LLM tokenization edge cases, BPE merges, whitespace traps, and why counting letters in strawberry became famous.",
    "Write a glossy travel brochure for a fictional geothermal research station called The Cathedral of Thermal Grace, with headers and visitor notes.",
    "Write a dramatic radio-play opening scene set aboard a deep-space relay vessel picking up a repeating mathematical pattern from a quiet sector.",
    "Write playful packaging copy for a fictional energy drink called Prefill Punch, with flavors, nutrition facts, and witty LLM ops taglines.",
    "Write a worldbuilding sketch of a clockwork city where 'slots' are literal brass tokens traded by couriers at dawn for priority passage.",
    "Write a structured engineering guide comparing TTFT, inter-token latency (ITL), p95 tail latency, and goodput SLOs for multi-agent coding harnesses.",
    "Write a calm postmortem template for an incident where a sudden thundering herd of 32 concurrent coding agents saturated an inference cluster.",
    "Write a lively sports-commentary play-by-play of a 16-stream parallel inference benchmark racing across a Blackwell GPU.",
    "Write a cozy bedtime story explaining how RadixAttention prefix trees let neighboring agents share memories without recomputing from scratch.",
    "Write a concise comparison of Marlin W4A16 vs CUTLASS W4A4 MoE kernels across batch sizes 1, 8, and 32.",
    "Write a punchy manifesto explaining why developer tools should feel instantaneous, legible, and restrained instead of bloated.",
]

MODEL_CATALOG = [
    {
        "id": "qwen4-nvfp4",
        "title": "Qwen4-35B-A3B Uncensored NVFP4",
        "shortTitle": "Qwen4 NVFP4",
        "badge": "Recommended",
        "gpuRequirement": "G4 only (Blackwell 96 GB)",
        "gpus": ["G4"],
        "engine": "SGLang qwen4 + DFlash2 + RadixCache",
        "repo": "dealignai/Qwen4-35B-A3B-UNCENSORED-NVFP4",
        "speed": "130-200 tok/s solo · 450-775 tok/s agg",
        "context": "262K (up to 1M) · ~1.05M BF16 KV",
        "setup": "~4-6m cold · ~45s warm",
        "whenToPick": "Best overall for daily coding and 1-32 parallel agents (pi, Codex, Claude Code). API-only.",
        "requiresHfToken": False,
        "defaults": {
            "profile": "speed",
            "spec": "dflash",
            "ctx": 262144,
            "kv": "bf16",
            "moe_backend": "auto",
            "hicache_gb": 0,
        },
    },
    {
        "id": "qwen4",
        "title": "Qwen4-35B-A3B Uncensored GGUF",
        "shortTitle": "Qwen4 GGUF",
        "badge": "Vision + Web UI",
        "gpuRequirement": "G4 / H100 / A100",
        "gpus": ["auto", "G4", "H100", "A100"],
        "engine": "Prebuilt llama.cpp CUDA-12.8 + MTP",
        "repo": "AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF",
        "speed": "Fast 4-8 unified KV slots",
        "context": "131K-524K · unified KV pool",
        "setup": "~2-4m cold (~20s prebuilt binary)",
        "whenToPick": "Pick for image/screenshot vision input, browser Web UI, or H100/A100 fallback when G4 is busy.",
        "requiresHfToken": False,
        "defaults": {
            "quant": "q8_0",
            "ctx": 131072,
            "reasoning": "auto",
            "vision": True,
            "mtp": True,
            "profile": "speed",
            "engine": "prebuilt",
            "kv": "q8_0",
            "gpu": "auto",
        },
    },
    {
        "id": "glm53",
        "title": "GLM-5.3-Flash 321B",
        "shortTitle": "GLM-5.3 321B",
        "badge": "321B MoE · 2–4 agents",
        "gpuRequirement": "G4 / H100",
        "gpus": ["G4", "H100", "auto"],
        "engine": "Maya Maxrio9 v3 · Multi-DFlash2 Q6_K · Batched MoE",
        "repo": "turboderp/GLM-5.3-Flash-exl3 (sc_*) · MikeRoz Uncensored",
        "speed": "2–4 agents batched · 99–188 tok/s solo",
        "context": "131K–262K · 64K VRAM KV · 32 RAM ckpts",
        "setup": "~5–8m cold (101–156 GiB EXL3)",
        "whenToPick": "Frontier 321B MoE tuned for 2–4 high-reasoning coding agents (sc_3.10bpw default, 1-click switch to MikeRoz uncensored).",
        "requiresHfToken": False,
        "defaults": {
            "variant": "stock",
            "tier": "3.05",
            "ctx": 131072,
            "profile": "agents",
            "engine": "v3",
            "kv": "auto",
            "gpu": "G4",
        },
    },
    {
        "id": "ds41",
        "title": "DeepSeek-V4.1-Flash Abliterated",
        "shortTitle": "DeepSeek-V4.1 748B",
        "badge": "748B · HF_TOKEN",
        "gpuRequirement": "G4 (176 GiB RAM + SSD)",
        "gpus": ["G4", "H100", "auto"],
        "engine": "Project Maya DS4 + SLOT_KEEP + INDEX_TC",
        "repo": "orcarouter/DeepSeek-V4.1-Flash-1017-abliterated-GGUF",
        "speed": "Highest raw intelligence",
        "context": "131K-262K · parallel RAM+SSD split",
        "setup": "~10-15m cold (275 GB gated repo)",
        "whenToPick": "Hardest reasoning tasks where maximum 748B capability outweighs setup time. Requires HF_TOKEN.",
        "requiresHfToken": True,
        "defaults": {
            "drafter": "xs2",
            "ctx": 131072,
            "profile": "single",
            "gpu": "G4",
        },
    },
]

GLOBAL_DEFAULTS: Dict[str, Any] = {
    "default_model": "qwen4-nvfp4",
    "port": 18100,
    "session": "colab-g4",
    "tunnel_mode": "fg",
    "notify": True,
    "wait_for_gpu": True,
    "bench": False,
    "bench_concur": 0,
    "gpu_order": "G4 H100",
}


def find_colab_bin() -> Optional[str]:
    env_bin = os.environ.get("COLAB_BIN")
    if env_bin and os.access(env_bin, os.X_OK):
        return env_bin
    local_bin = Path.home() / ".local" / "bin" / "colab"
    if local_bin.exists() and os.access(local_bin, os.X_OK):
        return str(local_bin)
    for d in os.environ.get("PATH", "").split(os.pathsep):
        cand = Path(d) / "colab"
        if cand.exists() and os.access(cand, os.X_OK):
            return str(cand)
    return None


def is_port_open(port: int, host: str = "127.0.0.1", timeout: float = 0.25) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def display_path(p: Path) -> str:
    home = str(Path.home())
    s = str(p)
    if s.startswith(home + "/"):
        return "~/" + s[len(home) + 1 :]
    return s


# ---------------------------------------------------------------------------
# Settings store (1:1 compatible with start.sh / tunnel.sh / stop.sh)
# ---------------------------------------------------------------------------
class SettingsStore:
    def __init__(self, path: Path) -> None:
        self.path = path
        self._lock = threading.Lock()

    def read_raw(self) -> Tuple[Dict[str, Any], Optional[str]]:
        with self._lock:
            if not self.path.exists():
                return {"version": 1, "global": {}, "models": {}, "ui": {}}, None
            try:
                raw = json.loads(self.path.read_text(encoding="utf-8"))
                if not isinstance(raw, dict):
                    raise ValueError("root must be a JSON object")
                out = {
                    "version": 1,
                    "global": raw.get("global") if isinstance(raw.get("global"), dict) else {},
                    "models": raw.get("models") if isinstance(raw.get("models"), dict) else {},
                    "ui": raw.get("ui") if isinstance(raw.get("ui"), dict) else {},
                }
                return out, None
            except Exception as exc:
                return {"version": 1, "global": {}, "models": {}, "ui": {}}, str(exc)

    def _atomic_write(self, data: Dict[str, Any]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(prefix=".settings-", suffix=".tmp", dir=str(self.path.parent))
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(data, fh, indent=2)
                fh.write("\n")
            os.chmod(tmp, 0o600)
            os.replace(tmp, self.path)
        except Exception:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise

    def save_global(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        g: Dict[str, Any] = {}
        dm = payload.get("default_model", "qwen4-nvfp4")
        if dm not in ("qwen4-nvfp4", "qwen4", "glm53", "ds41"):
            raise ValueError("Invalid default_model")
        g["default_model"] = dm

        port = int(payload.get("port", 18100))
        if not (1 <= port <= 65535):
            raise ValueError("Port must be between 1 and 65535")
        g["port"] = port

        sess = str(payload.get("session", "colab-g4")).strip()
        if not re.fullmatch(r"[A-Za-z0-9._-]{1,64}", sess):
            raise ValueError("Session name may only contain letters, digits, ., _, -")
        g["session"] = sess

        tm = str(payload.get("tunnel_mode", "fg"))
        if tm not in ("fg", "bg"):
            raise ValueError("tunnel_mode must be 'fg' or 'bg'")
        g["tunnel_mode"] = tm

        g["notify"] = bool(payload.get("notify", True))
        g["wait_for_gpu"] = bool(payload.get("wait_for_gpu", True))
        g["bench"] = bool(payload.get("bench", False))

        bc = int(payload.get("bench_concur", 0))
        if not (0 <= bc <= 32):
            raise ValueError("bench_concur must be 0..32")
        g["bench_concur"] = bc

        go_raw = str(payload.get("gpu_order", "G4 H100"))
        toks = [t.upper() for t in go_raw.split() if t.upper() in ("G4", "H100", "A100")]
        if not toks:
            raise ValueError("gpu_order must include at least one of G4, H100, A100")
        g["gpu_order"] = " ".join(toks)

        with self._lock:
            data = {"version": 1, "global": {}, "models": {}, "ui": {}}
            if self.path.exists():
                try:
                    loaded = json.loads(self.path.read_text(encoding="utf-8"))
                    if isinstance(loaded, dict):
                        data["models"] = loaded.get("models") if isinstance(loaded.get("models"), dict) else {}
                        data["ui"] = loaded.get("ui") if isinstance(loaded.get("ui"), dict) else {}
                except Exception:
                    pass
            data["global"] = g
            self._atomic_write(data)
            return data

    def save_model(self, family: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        if family not in ("qwen4-nvfp4", "qwen4", "glm53", "ds41"):
            raise ValueError(f"Unknown model family: {family}")

        entry: Dict[str, Any] = {}
        ctx = int(payload.get("ctx", 262144 if family == "qwen4-nvfp4" else 131072))
        if ctx <= 0:
            raise ValueError("ctx must be positive")
        entry["ctx"] = ctx

        if family == "qwen4-nvfp4":
            prof = str(payload.get("profile", "speed"))
            if prof not in ("speed", "concur"):
                raise ValueError("profile must be speed or concur")
            spec = str(payload.get("spec", "dflash"))
            if spec not in ("dflash", "nextn", "none"):
                raise ValueError("spec must be dflash, nextn, or none")
            kv = str(payload.get("kv", "bf16"))
            if kv not in ("bf16", "fp8_e4m3", "fp8_e5m2"):
                raise ValueError("kv must be bf16, fp8_e4m3, or fp8_e5m2")
            moe = str(payload.get("moe_backend", "auto"))
            if moe not in ("auto", "marlin", "flashinfer_cutlass"):
                raise ValueError("moe_backend must be auto, marlin, or flashinfer_cutlass")
            hc_raw = payload.get("hicache_gb", 0)
            if str(hc_raw).lower() == "auto":
                hc: Any = "auto"
            else:
                hc = int(hc_raw or 0)
                if not (0 <= hc <= 512):
                    raise ValueError("hicache_gb must be 0..512 or 'auto'")
            entry.update(
                {"profile": prof, "spec": spec, "kv": kv, "moe_backend": moe, "hicache_gb": hc}
            )
        elif family == "qwen4":
            quant = str(payload.get("quant", "q8_0"))
            if quant not in ("q8_0", "q6_k", "q5_k_m", "q4_k_m", "iq4_xs", "iq3_s", "iq2_xs", "iq2_xxs"):
                raise ValueError("Invalid quant")
            reas = str(payload.get("reasoning", "auto"))
            if reas not in ("auto", "on", "off"):
                raise ValueError("Invalid reasoning")
            prof = str(payload.get("profile", "speed"))
            if prof not in ("speed", "concur"):
                raise ValueError("Invalid profile")
            eng = str(payload.get("engine", "prebuilt"))
            if eng not in ("prebuilt", "source"):
                raise ValueError("Invalid engine")
            kv = str(payload.get("kv", "q8_0"))
            if kv not in ("q8_0", "bf16", "f16"):
                raise ValueError("Invalid kv")
            gpu = str(payload.get("gpu", "auto"))
            if gpu not in ("auto", "G4", "H100", "A100"):
                raise ValueError("Invalid gpu")
            entry.update(
                {
                    "quant": quant,
                    "reasoning": reas,
                    "vision": bool(payload.get("vision", True)),
                    "mtp": bool(payload.get("mtp", True)),
                    "profile": prof,
                    "engine": eng,
                    "kv": kv,
                    "gpu": gpu,
                }
            )
            par = payload.get("parallel")
            if par is not None and str(par).strip() != "":
                if isinstance(par, bool):
                    raise ValueError("parallel must be 1..8")
                p_int = int(par)
                if not (1 <= p_int <= 8):
                    raise ValueError("parallel must be 1..8")
                entry["parallel"] = p_int
        elif family == "glm53":
            variant = str(payload.get("variant", "stock"))
            if variant not in ("stock", "uncensored"):
                raise ValueError("Invalid variant")
            tier_raw = str(payload.get("tier", "3.05"))
            tier = {"2.60": "2.51", "3.10": "3.05", "4.10": "4.05"}.get(tier_raw, tier_raw)
            if tier not in ("2.51", "3.05", "4.05"):
                raise ValueError("Invalid tier")
            prof = str(payload.get("profile", "agents"))
            if prof not in ("agents", "single", "concur", "prefill-fast"):
                raise ValueError("Invalid profile")
            eng = str(payload.get("engine", "v3"))
            if eng not in ("v3", "stock"):
                raise ValueError("Invalid engine")
            if eng == "stock" and prof == "prefill-fast":
                raise ValueError("prefill-fast requires engine=v3")
            kv = str(payload.get("kv", "auto"))
            if kv not in ("auto", "int8", "k8v4"):
                raise ValueError("Invalid kv")
            gpu = str(payload.get("gpu", "G4"))
            if gpu not in ("auto", "G4", "H100"):
                raise ValueError("Invalid gpu")
            entry.update(
                {"variant": variant, "tier": tier, "profile": prof, "engine": eng, "kv": kv, "gpu": gpu}
            )
            par = payload.get("parallel")
            if par is not None and str(par).strip() != "":
                if isinstance(par, bool):
                    raise ValueError("parallel must be 1..8")
                p_int = int(par)
                if not (1 <= p_int <= 8):
                    raise ValueError("parallel must be 1..8")
                entry["parallel"] = p_int
        elif family == "ds41":
            dr = str(payload.get("drafter", "xs2"))
            if dr not in ("xs2", "full", "none"):
                raise ValueError("Invalid drafter")
            prof = str(payload.get("profile", "single"))
            if prof not in ("single", "concur"):
                raise ValueError("Invalid profile")
            gpu = str(payload.get("gpu", "G4"))
            if gpu not in ("auto", "G4", "H100"):
                raise ValueError("Invalid gpu")
            entry.update({"drafter": dr, "profile": prof, "gpu": gpu})
            par = payload.get("parallel")
            if par is not None and str(par).strip() != "":
                if isinstance(par, bool):
                    raise ValueError("parallel must be 1..8")
                p_int = int(par)
                if not (1 <= p_int <= 8):
                    raise ValueError("parallel must be 1..8")
                entry["parallel"] = p_int

        with self._lock:
            data = {"version": 1, "global": {}, "models": {}, "ui": {}}
            if self.path.exists():
                try:
                    loaded = json.loads(self.path.read_text(encoding="utf-8"))
                    if isinstance(loaded, dict):
                        data["global"] = loaded.get("global") if isinstance(loaded.get("global"), dict) else {}
                        data["models"] = loaded.get("models") if isinstance(loaded.get("models"), dict) else {}
                        data["ui"] = loaded.get("ui") if isinstance(loaded.get("ui"), dict) else {}
                except Exception:
                    pass
            data["models"][family] = entry
            self._atomic_write(data)
            return data

    def save_ui(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        mode = str(payload.get("mode", "dark"))
        if mode not in ("system", "dark", "light"):
            raise ValueError("mode must be system, dark, or light")
        palette = str(payload.get("palette", "obsidian"))
        if palette not in (
            "obsidian",
            "graphite",
            "midnight",
            "tokyonight",
            "catppuccin",
            "rosepine",
            "nordic",
            "emerald",
            "gruvbox",
            "caffeine",
        ):
            raise ValueError("Invalid palette")
        accent = str(payload.get("accent", "default"))
        if accent not in ("default", "amber", "emerald", "cobalt", "copper", "violet", "mono"):
            raise ValueError("Invalid accent")
        density = str(payload.get("density", "comfortable"))
        if density not in ("comfortable", "compact"):
            raise ValueError("Invalid density")
        radius = str(payload.get("radius", "default"))
        if radius not in ("sharp", "default", "soft"):
            raise ValueError("Invalid radius")

        ui_cfg = {
            "mode": mode,
            "palette": palette,
            "accent": accent,
            "density": density,
            "radius": radius,
        }
        with self._lock:
            data = {"version": 1, "global": {}, "models": {}, "ui": {}}
            if self.path.exists():
                try:
                    loaded = json.loads(self.path.read_text(encoding="utf-8"))
                    if isinstance(loaded, dict):
                        data["global"] = loaded.get("global") if isinstance(loaded.get("global"), dict) else {}
                        data["models"] = loaded.get("models") if isinstance(loaded.get("models"), dict) else {}
                except Exception:
                    pass
            data["ui"] = ui_cfg
            self._atomic_write(data)
            return data

    def reset(self, target: str) -> Dict[str, Any]:
        if target not in ("all", "global", "ui", "qwen4-nvfp4", "qwen4", "glm53", "ds41"):
            raise ValueError(f"Unknown reset target: {target}")
        with self._lock:
            if target == "all":
                if self.path.exists():
                    self.path.unlink()
                return {"version": 1, "global": {}, "models": {}, "ui": {}}
            if not self.path.exists():
                return {"version": 1, "global": {}, "models": {}, "ui": {}}
            try:
                data = json.loads(self.path.read_text(encoding="utf-8"))
                if not isinstance(data, dict):
                    data = {}
            except Exception:
                self.path.unlink()
                return {"version": 1, "global": {}, "models": {}, "ui": {}}

            if target == "global":
                data["global"] = {}
            elif target == "ui":
                data["ui"] = {}
            elif isinstance(data.get("models"), dict):
                data["models"].pop(target, None)

            has_g = isinstance(data.get("global"), dict) and len(data["global"]) > 0
            has_m = isinstance(data.get("models"), dict) and len(data["models"]) > 0
            has_u = isinstance(data.get("ui"), dict) and len(data["ui"]) > 0
            if not has_g and not has_m and not has_u:
                self.path.unlink()
                return {"version": 1, "global": {}, "models": {}, "ui": {}}
            data["version"] = 1
            self._atomic_write(data)
            return {
                "version": 1,
                "global": data.get("global", {}),
                "models": data.get("models", {}),
                "ui": data.get("ui", {}),
            }


# ---------------------------------------------------------------------------
# Persistent & Session Token Usage Store (client traffic, In / Cached / Out)
# ---------------------------------------------------------------------------
class TokenUsageStore:
    FLUSH_INTERVAL_S = 2.0

    def __init__(self, path: Path) -> None:
        self.path = path
        self._lock = threading.Lock()
        now = time.time()
        self._all_time: Dict[str, Any] = self._empty_bucket(now)
        self._session: Dict[str, Any] = self._empty_bucket(now)
        self._dirty_event = False
        self._dirty_disk = False
        self._last_flush = 0.0
        self._load()

    @staticmethod
    def _empty_bucket(now: float) -> Dict[str, Any]:
        return {
            "started_at": now,
            "updated_at": None,
            "requests": 0,
            "input_tokens": 0,
            "cached_tokens": 0,
            "output_tokens": 0,
            "models": {},
        }

    @staticmethod
    def normalize_model(model: Optional[str]) -> str:
        s = (model or "").strip()
        return s[:160] if s else "unknown"

    @staticmethod
    def _safe_int(val: Any) -> int:
        try:
            return max(0, int(val))
        except (TypeError, ValueError):
            return 0

    def _load(self) -> None:
        if not self.path.exists():
            return
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
            if not isinstance(raw, dict):
                return
            now = time.time()
            started = raw.get("started_at")
            updated = raw.get("updated_at")
            bucket = self._empty_bucket(float(started) if isinstance(started, (int, float)) else now)
            if isinstance(updated, (int, float)):
                bucket["updated_at"] = float(updated)

            raw_models = raw.get("models")
            models: Dict[str, Dict[str, Any]] = {}
            if isinstance(raw_models, dict):
                for m_name, m_val in raw_models.items():
                    if not isinstance(m_name, str) or not isinstance(m_val, dict):
                        continue
                    key = self.normalize_model(m_name)
                    reqs = self._safe_int(m_val.get("requests"))
                    in_t = self._safe_int(m_val.get("input_tokens"))
                    cd_t = self._safe_int(m_val.get("cached_tokens"))
                    out_t = self._safe_int(m_val.get("output_tokens"))
                    if reqs == 0 and in_t == 0 and cd_t == 0 and out_t == 0:
                        continue
                    lu = m_val.get("last_used_at")
                    models[key] = {
                        "requests": reqs,
                        "input_tokens": in_t,
                        "cached_tokens": cd_t,
                        "output_tokens": out_t,
                        "last_used_at": float(lu) if isinstance(lu, (int, float)) else bucket["updated_at"],
                    }

            if models:
                bucket["models"] = models
                bucket["requests"] = sum(m["requests"] for m in models.values())
                bucket["input_tokens"] = sum(m["input_tokens"] for m in models.values())
                bucket["cached_tokens"] = sum(m["cached_tokens"] for m in models.values())
                bucket["output_tokens"] = sum(m["output_tokens"] for m in models.values())
            else:
                totals = raw.get("totals") if isinstance(raw.get("totals"), dict) else {}
                bucket["requests"] = self._safe_int(totals.get("requests"))
                bucket["input_tokens"] = self._safe_int(totals.get("input_tokens"))
                bucket["cached_tokens"] = self._safe_int(totals.get("cached_tokens"))
                bucket["output_tokens"] = self._safe_int(totals.get("output_tokens"))
            self._all_time = bucket
        except Exception:
            return

    def _atomic_write(self, data: Dict[str, Any]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(prefix=".usage-", suffix=".tmp", dir=str(self.path.parent))
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(data, fh, indent=2)
                fh.write("\n")
            os.chmod(tmp, 0o600)
            os.replace(tmp, self.path)
        except Exception:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise

    def _apply_bucket(
        self,
        bucket: Dict[str, Any],
        model: str,
        d_req: int,
        d_in: int,
        d_cached: int,
        d_out: int,
        now: float,
    ) -> None:
        bucket["requests"] = max(0, bucket["requests"] + d_req)
        bucket["input_tokens"] = max(0, bucket["input_tokens"] + d_in)
        bucket["cached_tokens"] = max(0, bucket["cached_tokens"] + d_cached)
        bucket["output_tokens"] = max(0, bucket["output_tokens"] + d_out)
        bucket["updated_at"] = now

        models = bucket["models"]
        entry = models.get(model)
        if entry is None:
            entry = {
                "requests": 0,
                "input_tokens": 0,
                "cached_tokens": 0,
                "output_tokens": 0,
                "last_used_at": now,
            }
            models[model] = entry
        entry["requests"] = max(0, entry["requests"] + d_req)
        entry["input_tokens"] = max(0, entry["input_tokens"] + d_in)
        entry["cached_tokens"] = max(0, entry["cached_tokens"] + d_cached)
        entry["output_tokens"] = max(0, entry["output_tokens"] + d_out)
        if d_req > 0 or d_in > 0 or d_cached > 0 or d_out > 0:
            entry["last_used_at"] = now
        if (
            entry["requests"] == 0
            and entry["input_tokens"] == 0
            and entry["cached_tokens"] == 0
            and entry["output_tokens"] == 0
        ):
            models.pop(model, None)

    def record_delta(
        self,
        model: Optional[str],
        d_req: int = 0,
        d_in: int = 0,
        d_cached: int = 0,
        d_out: int = 0,
    ) -> None:
        if d_req == 0 and d_in == 0 and d_cached == 0 and d_out == 0:
            return
        key = self.normalize_model(model)
        now = time.time()
        with self._lock:
            self._apply_bucket(self._all_time, key, d_req, d_in, d_cached, d_out, now)
            self._apply_bucket(self._session, key, d_req, d_in, d_cached, d_out, now)
            self._dirty_event = True
            self._dirty_disk = True

    def reattribute_model(
        self,
        old_model: Optional[str],
        new_model: Optional[str],
        req: int,
        in_tok: int,
        cached_tok: int,
        out_tok: int,
    ) -> None:
        old_key = self.normalize_model(old_model)
        new_key = self.normalize_model(new_model)
        if old_key == new_key or (req == 0 and in_tok == 0 and cached_tok == 0 and out_tok == 0):
            return
        now = time.time()
        with self._lock:
            moved_any = False
            for bucket in (self._all_time, self._session):
                old_entry = bucket["models"].get(old_key)
                if not old_entry:
                    continue
                m_req = min(old_entry["requests"], max(0, req))
                m_in = min(old_entry["input_tokens"], max(0, in_tok))
                m_cd = min(old_entry["cached_tokens"], max(0, cached_tok))
                m_out = min(old_entry["output_tokens"], max(0, out_tok))
                if m_req == 0 and m_in == 0 and m_cd == 0 and m_out == 0:
                    continue
                moved_any = True
                old_entry["requests"] -= m_req
                old_entry["input_tokens"] -= m_in
                old_entry["cached_tokens"] -= m_cd
                old_entry["output_tokens"] -= m_out
                if (
                    old_entry["requests"] == 0
                    and old_entry["input_tokens"] == 0
                    and old_entry["cached_tokens"] == 0
                    and old_entry["output_tokens"] == 0
                ):
                    bucket["models"].pop(old_key, None)

                new_entry = bucket["models"].get(new_key)
                if new_entry is None:
                    new_entry = {
                        "requests": 0,
                        "input_tokens": 0,
                        "cached_tokens": 0,
                        "output_tokens": 0,
                        "last_used_at": now,
                    }
                    bucket["models"][new_key] = new_entry
                new_entry["requests"] += m_req
                new_entry["input_tokens"] += m_in
                new_entry["cached_tokens"] += m_cd
                new_entry["output_tokens"] += m_out
                new_entry["last_used_at"] = now
                bucket["updated_at"] = now
            if moved_any:
                self._dirty_event = True
                self._dirty_disk = True

    def flush(self, force: bool = False) -> None:
        now = time.time()
        payload: Optional[Dict[str, Any]] = None
        with self._lock:
            if not self._dirty_disk:
                return
            if not force and (now - self._last_flush) < self.FLUSH_INTERVAL_S:
                return
            b = self._all_time
            payload = {
                "version": 1,
                "started_at": b["started_at"],
                "updated_at": b["updated_at"],
                "totals": {
                    "requests": b["requests"],
                    "input_tokens": b["input_tokens"],
                    "cached_tokens": b["cached_tokens"],
                    "output_tokens": b["output_tokens"],
                },
                "models": {
                    k: {
                        "requests": v["requests"],
                        "input_tokens": v["input_tokens"],
                        "cached_tokens": v["cached_tokens"],
                        "output_tokens": v["output_tokens"],
                        "last_used_at": v["last_used_at"],
                    }
                    for k, v in b["models"].items()
                },
            }
            self._dirty_disk = False
            self._last_flush = now
        if payload is not None:
            try:
                self._atomic_write(payload)
            except OSError:
                with self._lock:
                    self._dirty_disk = True

    def reset(self, scope: str = "session") -> Dict[str, Any]:
        if scope not in ("session", "all"):
            raise ValueError("Reset scope must be 'session' or 'all'")
        now = time.time()
        with self._lock:
            self._session = self._empty_bucket(now)
            if scope == "all":
                self._all_time = self._empty_bucket(now)
                self._dirty_disk = True
            self._dirty_event = True
        if scope == "all":
            self.flush(force=True)
        return self.snapshot()

    def pop_dirty(self) -> bool:
        with self._lock:
            was = self._dirty_event
            self._dirty_event = False
            return was

    @staticmethod
    def _format_bucket(b: Dict[str, Any]) -> Dict[str, Any]:
        in_t = b["input_tokens"]
        cd_t = b["cached_tokens"]
        out_t = b["output_tokens"]
        prompt_t = in_t + cd_t
        cache_pct = round((cd_t / prompt_t) * 100.0, 1) if prompt_t > 0 else None
        model_rows: List[Dict[str, Any]] = []
        for name, m in b["models"].items():
            m_in = m["input_tokens"]
            m_cd = m["cached_tokens"]
            m_out = m["output_tokens"]
            m_tot = m_in + m_cd + m_out
            m_prompt = m_in + m_cd
            m_cache = round((m_cd / m_prompt) * 100.0, 1) if m_prompt > 0 else None
            model_rows.append(
                {
                    "model": name,
                    "requests": m["requests"],
                    "input_tokens": m_in,
                    "cached_tokens": m_cd,
                    "output_tokens": m_out,
                    "total_tokens": m_tot,
                    "cache_hit_pct": m_cache,
                    "last_used_at": m["last_used_at"],
                }
            )
        model_rows.sort(key=lambda r: (-r["total_tokens"], -r["requests"], r["model"]))
        return {
            "started_at": b["started_at"],
            "updated_at": b["updated_at"],
            "requests": b["requests"],
            "input_tokens": in_t,
            "cached_tokens": cd_t,
            "output_tokens": out_t,
            "total_tokens": in_t + cd_t + out_t,
            "cache_hit_pct": cache_pct,
            "models": model_rows,
        }

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "all_time": self._format_bucket(self._all_time),
                "session": self._format_bucket(self._session),
                "path": display_path(self.path),
            }


# ---------------------------------------------------------------------------
# Event Hub (SSE fan-out to connected browser clients)
# ---------------------------------------------------------------------------
class EventHub:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._subs: List[queue.Queue] = []

    def subscribe(self) -> queue.Queue:
        q: queue.Queue = queue.Queue(maxsize=256)
        with self._lock:
            self._subs.append(q)
        return q

    def unsubscribe(self, q: queue.Queue) -> None:
        with self._lock:
            try:
                self._subs.remove(q)
            except ValueError:
                pass

    def publish(self, event_type: str, payload: Any) -> None:
        msg = f"event: {event_type}\ndata: {json.dumps(payload, separators=(',', ':'))}\n\n"
        with self._lock:
            dead: List[queue.Queue] = []
            for q in self._subs:
                try:
                    q.put_nowait(msg)
                except queue.Full:
                    try:
                        q.get_nowait()
                        q.put_nowait(msg)
                    except Exception:
                        dead.append(q)
            for d in dead:
                try:
                    self._subs.remove(d)
                except ValueError:
                    pass


# ---------------------------------------------------------------------------
# Live Stream Tracker (powers the Live Streams Wall & Aggregate Sparkline)
# ---------------------------------------------------------------------------
class LiveStreamTracker:
    MAX_STREAMS = 32
    SPARKLINE_POINTS = 64

    def __init__(self, hub: EventHub, usage: Optional[TokenUsageStore] = None) -> None:
        self.hub = hub
        self.usage = usage
        self._lock = threading.Lock()
        self._streams: "collections.OrderedDict[str, Dict[str, Any]]" = collections.OrderedDict()
        self._sparkline: collections.deque = collections.deque(maxlen=self.SPARKLINE_POINTS)
        self._aggregate_peak: float = 0.0
        self._session_tokens: int = 0
        self._dirty = False

    def _sync_usage_locked(self, rec: Dict[str, Any], server_model: Optional[str] = None) -> None:
        if self.usage is None or rec["source"] != "client":
            return
        if server_model and server_model.strip():
            clean_srv = server_model.strip()
            if clean_srv != rec["model"]:
                rec["model"] = clean_srv
        desired_model = TokenUsageStore.normalize_model(rec["model"])
        old_model = rec["_usage_model"]
        if old_model and old_model != desired_model:
            self.usage.reattribute_model(
                old_model,
                desired_model,
                rec["_usage_req"],
                rec["_usage_in"],
                rec["_usage_cached"],
                rec["_usage_out"],
            )
            rec["_usage_model"] = desired_model
        elif not old_model:
            rec["_usage_model"] = desired_model

        should_count = (
            rec["tokens"] > 0
            or rec["prompt_tokens"] is not None
            or rec["_authoritative_out"] is not None
            or (rec["finished_at"] is not None and not rec["error"])
        )
        if not should_count:
            return

        pt = rec["prompt_tokens"] or 0
        cd = min(pt, rec["cached_tokens"] or 0) if rec["cached_tokens"] is not None else 0
        in_tok = max(0, pt - cd)
        out_tok = rec["_authoritative_out"] if rec["_authoritative_out"] is not None else max(0, rec["tokens"])
        req_cnt = 1

        d_req = req_cnt - rec["_usage_req"]
        d_in = in_tok - rec["_usage_in"]
        d_cd = cd - rec["_usage_cached"]
        d_out = out_tok - rec["_usage_out"]
        if d_req or d_in or d_cd or d_out:
            rec["_usage_req"] = req_cnt
            rec["_usage_in"] = in_tok
            rec["_usage_cached"] = cd
            rec["_usage_out"] = out_tok
            self.usage.record_delta(rec["_usage_model"], d_req=d_req, d_in=d_in, d_cached=d_cd, d_out=d_out)

    def start_stream(
        self,
        title: str,
        model: str,
        source: str,
        api_format: str,
        max_tokens: Optional[int] = None,
    ) -> str:
        sid = uuid.uuid4().hex[:10]
        now = time.time()
        clean_title = re.sub(r"\s+", " ", (title or "Streaming request").strip())[:90]
        rec: Dict[str, Any] = {
            "id": sid,
            "title": clean_title or "Streaming request",
            "model": (model or "").strip(),
            "source": source,  # "client" | "burst"
            "api_format": api_format,  # "openai" | "anthropic"
            "status": "prefill",  # "prefill" | "streaming" | "done" | "error"
            "started_at": now,
            "first_token_at": None,
            "finished_at": None,
            "ttft_ms": None,
            "tokens": 0,
            "max_tokens": max_tokens,
            "tok_s": 0.0,
            "peak_tok_s": 0.0,
            "prompt_tokens": None,
            "cached_tokens": None,
            "cache_hit_pct": None,
            "reasoning_chars": 0,
            "reasoning_text": "",
            "content_text": "",
            "error": None,
            "_events": collections.deque(),  # (timestamp, delta_tokens) for rolling 1.5s tok/s
            "_in_think_tag": False,
            "_authoritative_out": None,
            "_usage_model": "",
            "_usage_req": 0,
            "_usage_in": 0,
            "_usage_cached": 0,
            "_usage_out": 0,
        }
        with self._lock:
            self._streams[sid] = rec
            self._streams.move_to_end(sid)
            while len(self._streams) > self.MAX_STREAMS:
                # Prefer evicting oldest completed stream before active ones
                evicted = False
                for k, v in list(self._streams.items()):
                    if v["status"] in ("done", "error"):
                        del self._streams[k]
                        evicted = True
                        break
                if not evicted:
                    self._streams.popitem(last=False)
            self._dirty = True
        return sid

    def record_delta(
        self,
        sid: str,
        content_delta: str = "",
        reasoning_delta: str = "",
        delta_tokens: int = 0,
        model: Optional[str] = None,
    ) -> None:
        now = time.time()
        with self._lock:
            rec = self._streams.get(sid)
            if not rec:
                return
            if model and not rec["model"]:
                rec["model"] = model

            # Handle inline <think>...</think> tags if server didn't split reasoning_content
            if content_delta and not reasoning_delta:
                if "<think>" in content_delta:
                    before, after = content_delta.split("<think>", 1)
                    rec["_in_think_tag"] = True
                    content_delta = before
                    if "</think>" in after:
                        r_part, c_part = after.split("</think>", 1)
                        reasoning_delta = r_part
                        content_delta += c_part
                        rec["_in_think_tag"] = False
                    else:
                        reasoning_delta = after
                elif rec["_in_think_tag"]:
                    if "</think>" in content_delta:
                        r_part, c_part = content_delta.split("</think>", 1)
                        reasoning_delta = r_part
                        content_delta = c_part
                        rec["_in_think_tag"] = False
                    else:
                        reasoning_delta = content_delta
                        content_delta = ""

            if rec["first_token_at"] is None and (content_delta or reasoning_delta or delta_tokens > 0):
                rec["first_token_at"] = now
                rec["ttft_ms"] = round((now - rec["started_at"]) * 1000.0, 1)
                rec["status"] = "streaming"

            if reasoning_delta:
                rec["reasoning_chars"] += len(reasoning_delta)
                rec["reasoning_text"] = (rec["reasoning_text"] + reasoning_delta)[-12000:]
            if content_delta:
                rec["content_text"] = (rec["content_text"] + content_delta)[-16000:]

            inc = delta_tokens if delta_tokens > 0 else (1 if (content_delta or reasoning_delta) else 0)
            if inc > 0:
                rec["tokens"] += inc
                self._session_tokens += inc
                ev = rec["_events"]
                ev.append((now, inc))
                cutoff = now - 1.5
                while ev and ev[0][0] < cutoff:
                    ev.popleft()
                if len(ev) >= 2:
                    span = max(0.15, now - ev[0][0])
                    win_toks = sum(x[1] for x in ev)
                    rate = win_toks / span
                else:
                    span = max(0.05, now - (rec["first_token_at"] or rec["started_at"]))
                    rate = rec["tokens"] / span
                rec["tok_s"] = round(rate, 1)
                if rate > rec["peak_tok_s"] and rec["tokens"] >= 3:
                    rec["peak_tok_s"] = round(rate, 1)
                cur_agg = sum(
                    r["tok_s"]
                    for r in self._streams.values()
                    if r["status"] in ("prefill", "streaming")
                )
                if cur_agg > self._aggregate_peak:
                    self._aggregate_peak = round(cur_agg, 1)

            self._sync_usage_locked(rec, server_model=model)
            self._dirty = True

    def record_usage(
        self,
        sid: str,
        prompt_tokens: Optional[int] = None,
        completion_tokens: Optional[int] = None,
        cached_tokens: Optional[int] = None,
        model: Optional[str] = None,
    ) -> None:
        with self._lock:
            rec = self._streams.get(sid)
            if not rec:
                return
            if prompt_tokens is not None and prompt_tokens >= 0:
                rec["prompt_tokens"] = int(prompt_tokens)
            if cached_tokens is not None and cached_tokens >= 0:
                rec["cached_tokens"] = int(cached_tokens)
            if rec["prompt_tokens"] and rec["cached_tokens"] is not None:
                rec["cache_hit_pct"] = round(
                    min(100.0, (rec["cached_tokens"] / max(1, rec["prompt_tokens"])) * 100.0), 1
                )
            if completion_tokens is not None and completion_tokens >= 0:
                ct_int = int(completion_tokens)
                rec["_authoritative_out"] = ct_int
                if ct_int > rec["tokens"]:
                    diff = ct_int - rec["tokens"]
                    rec["tokens"] = ct_int
                    self._session_tokens += diff
            self._sync_usage_locked(rec, server_model=model)
            self._dirty = True

    def finish_stream(self, sid: str, error: Optional[str] = None) -> None:
        now = time.time()
        should_flush = False
        with self._lock:
            rec = self._streams.get(sid)
            if not rec:
                return
            rec["finished_at"] = now
            rec["status"] = "error" if error else "done"
            rec["error"] = error
            if rec["first_token_at"] is not None and rec["tokens"] > 1:
                decode_s = max(0.02, now - rec["first_token_at"])
                final_rate = (rec["tokens"] - 1) / decode_s
                rec["tok_s"] = round(final_rate, 1)
                if final_rate > rec["peak_tok_s"]:
                    rec["peak_tok_s"] = round(final_rate, 1)
                if final_rate > self._aggregate_peak:
                    self._aggregate_peak = round(final_rate, 1)
                if len(self._sparkline) == 0:
                    self._sparkline.append(round(final_rate, 1))
            self._sync_usage_locked(rec)
            should_flush = self.usage is not None and rec["source"] == "client"
            self._dirty = True
        if should_flush and self.usage is not None:
            self.usage.flush(force=True)

    def clear_finished(self) -> int:
        with self._lock:
            removed = 0
            for k in list(self._streams.keys()):
                if self._streams[k]["status"] in ("done", "error"):
                    del self._streams[k]
                    removed += 1
            if not self._streams:
                self._aggregate_peak = 0.0
                self._session_tokens = 0
                self._sparkline.clear()
            self._dirty = True
            return removed

    def snapshot(self, tick_sparkline: bool = False) -> Dict[str, Any]:
        now = time.time()
        with self._lock:
            active_count = 0
            agg_tok_s = 0.0
            total_tokens = 0
            recent_cache_hits: List[float] = []
            items: List[Dict[str, Any]] = []

            for rec in self._streams.values():
                is_active = rec["status"] in ("prefill", "streaming")
                # Decay instantaneous rate if an active stream paused > 2s
                cur_rate = rec["tok_s"]
                if is_active:
                    active_count += 1
                    ev = rec["_events"]
                    if ev and (now - ev[-1][0]) > 2.0:
                        cur_rate = 0.0
                    agg_tok_s += cur_rate
                total_tokens += rec["tokens"]
                if rec["cache_hit_pct"] is not None:
                    recent_cache_hits.append(rec["cache_hit_pct"])

                end_t = rec["finished_at"] or now
                duration_s = round(max(0.0, end_t - rec["started_at"]), 2)
                progress = None
                if rec["status"] == "done":
                    progress = 1.0
                elif rec["max_tokens"] and rec["max_tokens"] > 0:
                    progress = min(0.98, rec["tokens"] / float(rec["max_tokens"]))

                items.append(
                    {
                        "id": rec["id"],
                        "title": rec["title"],
                        "model": rec["model"],
                        "source": rec["source"],
                        "api_format": rec["api_format"],
                        "status": rec["status"],
                        "started_at": rec["started_at"],
                        "duration_s": duration_s,
                        "ttft_ms": rec["ttft_ms"],
                        "tokens": rec["tokens"],
                        "max_tokens": rec["max_tokens"],
                        "tok_s": round(cur_rate, 1),
                        "peak_tok_s": rec["peak_tok_s"],
                        "prompt_tokens": rec["prompt_tokens"],
                        "cached_tokens": rec["cached_tokens"],
                        "cache_hit_pct": rec["cache_hit_pct"],
                        "reasoning_chars": rec["reasoning_chars"],
                        "reasoning_text": rec["reasoning_text"],
                        "content_text": rec["content_text"],
                        "progress": progress,
                        "error": rec["error"],
                    }
                )

            agg_rounded = round(agg_tok_s, 1)
            if agg_rounded > self._aggregate_peak:
                self._aggregate_peak = agg_rounded
            if tick_sparkline and (active_count > 0 or len(self._sparkline) > 0):
                self._sparkline.append(agg_rounded)

            avg_cache_hit = (
                round(sum(recent_cache_hits) / len(recent_cache_hits), 1)
                if recent_cache_hits
                else None
            )

            # Newest active/recent first, preserving insertion order inside active burst
            return {
                "aggregate_tok_s": agg_rounded,
                "aggregate_peak_tok_s": round(self._aggregate_peak, 1),
                "total_tokens": total_tokens,
                "session_tokens": self._session_tokens,
                "active_streams": active_count,
                "total_streams": len(items),
                "avg_cache_hit_pct": avg_cache_hit,
                "sparkline": list(self._sparkline),
                "streams": items,
            }

    def pop_dirty(self) -> bool:
        with self._lock:
            was = self._dirty
            self._dirty = False
            return was


# ---------------------------------------------------------------------------
# Log Buffer + Runner (executes start.sh / stop.sh / tunnel.sh with live logs)
# ---------------------------------------------------------------------------
class LogAndJobManager:
    MAX_LOGS = 800

    def __init__(self, hub: EventHub) -> None:
        self.hub = hub
        self._lock = threading.Lock()
        self._logs: collections.deque = collections.deque(maxlen=self.MAX_LOGS)
        self._seq = 0
        self._proc: Optional[subprocess.Popen] = None
        self._job: Optional[Dict[str, Any]] = None

    def _classify_level(self, msg: str) -> str:
        low = msg.lower()
        if "✗" in msg or "error:" in low or "failed" in low or "traceback" in low or "fatal" in low:
            return "error"
        if "!" in msg[:6] or "warn" in low or "busy" in low or "retrying" in low or "disconnected" in low:
            return "warning"
        if "✓" in msg or "ready" in low or "200 ok" in low or "allocated" in low or "saved " in low:
            return "success"
        return "info"

    def append(self, message: str, source: str = "dashboard", level: Optional[str] = None) -> Dict[str, Any]:
        clean = ANSI_ESCAPE_RE.sub("", message).rstrip()
        if not clean:
            return {}
        lvl = level or self._classify_level(clean)
        with self._lock:
            self._seq += 1
            entry = {
                "id": self._seq,
                "ts": time.time(),
                "level": lvl,
                "source": source,
                "message": clean,
            }
            self._logs.append(entry)
        self.hub.publish("log_line", entry)
        return entry

    def get_logs(self) -> List[Dict[str, Any]]:
        with self._lock:
            return list(self._logs)

    def clear_logs(self) -> None:
        with self._lock:
            self._logs.clear()
        self.hub.publish("logs_cleared", {"ok": True})

    def get_job(self) -> Optional[Dict[str, Any]]:
        with self._lock:
            if not self._job:
                return None
            j = dict(self._job)
            if j["running"]:
                j["elapsed_s"] = round(time.time() - j["started_at"], 1)
            return j

    def start_job(
        self,
        name: str,
        cmd: List[str],
        env_extra: Optional[Dict[str, str]] = None,
        on_done=None,
    ) -> Dict[str, Any]:
        with self._lock:
            if self._proc is not None and self._proc.poll() is None:
                raise RuntimeError(f"Another action ({self._job['name']}) is already running")
            env = dict(os.environ)
            env["NO_COLOR"] = "1"
            if env_extra:
                env.update(env_extra)
            proc = subprocess.Popen(
                cmd,
                cwd=str(SCRIPT_DIR),
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                bufsize=1,
                env=env,
                start_new_session=True,
            )
            self._proc = proc
            self._job = {
                "id": uuid.uuid4().hex[:8],
                "name": name,
                "command": " ".join(cmd),
                "pid": proc.pid,
                "running": True,
                "started_at": time.time(),
                "finished_at": None,
                "exit_code": None,
                "elapsed_s": 0.0,
            }
            job_snap = dict(self._job)

        self.append(f"$ {' '.join(cmd)}", source=name, level="info")
        self.hub.publish("job_state", job_snap)

        def _pump() -> None:
            rc = -1
            try:
                assert proc.stdout is not None
                for raw in proc.stdout:
                    self.append(raw, source=name)
                rc = proc.wait()
            except Exception as exc:
                self.append(f"Runner error: {exc}", source=name, level="error")
            finally:
                with self._lock:
                    if self._job:
                        self._job["running"] = False
                        self._job["finished_at"] = time.time()
                        self._job["exit_code"] = rc
                        self._job["elapsed_s"] = round(
                            self._job["finished_at"] - self._job["started_at"], 1
                        )
                        snap = dict(self._job)
                    else:
                        snap = None
                    self._proc = None
                self.append(
                    f"Action '{name}' finished (exit={rc})",
                    source=name,
                    level="success" if rc == 0 else "error",
                )
                if snap:
                    self.hub.publish("job_state", snap)
                if on_done:
                    try:
                        on_done(rc)
                    except Exception:
                        pass

        threading.Thread(target=_pump, daemon=True).start()
        return job_snap

    def cancel_job(self) -> bool:
        with self._lock:
            proc = self._proc
            name = self._job["name"] if self._job else "job"
        if proc is None or proc.poll() is not None:
            return False
        self.append(f"Cancelling '{name}' (PID {proc.pid})...", source="dashboard", level="warning")
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        except Exception:
            try:
                proc.terminate()
            except Exception:
                pass
        return True


# ---------------------------------------------------------------------------
# Colab Account & Live Model Telemetry Poller
# ---------------------------------------------------------------------------
class ColabInspector:
    def __init__(self, colab_bin: Optional[str]) -> None:
        self.colab_bin = colab_bin
        self._lock = threading.Lock()
        self._cache: Dict[str, Any] = {
            "cli_available": bool(colab_bin),
            "email": None,
            "balance_cu": None,
            "g4_hours": None,
            "h100_hours": None,
            "usage_rate": None,
            "active_assignments": None,
            "sessions": [],
            "updated_at": None,
            "error": None,
        }
        self._last_fetch = 0.0

    def _run_colab(self, args: List[str], timeout: float = 10.0) -> Tuple[int, str]:
        if not self.colab_bin:
            return 127, "colab CLI not found"
        try:
            r = subprocess.run(
                [self.colab_bin] + args,
                capture_output=True,
                text=True,
                timeout=timeout,
            )
            return r.returncode, (r.stdout or "") + (r.stderr or "")
        except subprocess.TimeoutExpired:
            return 124, "timeout"
        except Exception as exc:
            return 1, str(exc)

    def fetch(self, force: bool = False) -> Dict[str, Any]:
        now = time.time()
        with self._lock:
            if not force and (now - self._last_fetch) < 20.0 and self._cache["updated_at"] is not None:
                return dict(self._cache)

        if not self.colab_bin:
            with self._lock:
                self._cache["cli_available"] = False
                self._cache["error"] = "google-colab-cli not installed"
                self._cache["updated_at"] = now
                self._last_fetch = now
                return dict(self._cache)

        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
            fw = ex.submit(self._run_colab, ["whoami"])
            fu = ex.submit(self._run_colab, ["usage"])
            fs = ex.submit(self._run_colab, ["sessions"])
            _, w_out = fw.result()
            _, u_out = fu.result()
            _, s_out = fs.result()

        email = None
        m = re.search(r"^\s*Email:\s*(.+)$", w_out, re.M)
        if m:
            email = m.group(1).strip()

        balance = None
        m = re.search(r"^\s*Current balance:\s*([0-9]+(?:\.[0-9]+)?)", u_out, re.M)
        if m:
            balance = float(m.group(1))

        rate = None
        m = re.search(r"^\s*Usage rate:\s*(.+)$", u_out, re.M)
        if m:
            rate = m.group(1).strip()

        assignments = None
        m = re.search(r"^\s*Active assignments:\s*([0-9]+)", u_out, re.M)
        if m:
            assignments = int(m.group(1))

        sessions: List[Dict[str, Any]] = []
        if s_out and not re.search(r"no active sessions|traceback", s_out, re.I):
            for line in s_out.splitlines():
                line = line.strip()
                if not line:
                    continue
                sm = re.match(r"^\[([^\]]+)\]\s+(.*)$", line)
                if sm:
                    sname, detail = sm.group(1), sm.group(2)
                    hw_m = re.search(r"Hardware:\s*([A-Za-z0-9]+)", detail)
                    sessions.append(
                        {
                            "name": sname,
                            "gpu": hw_m.group(1) if hw_m else "GPU",
                            "raw": detail,
                        }
                    )

        res = {
            "cli_available": True,
            "email": email,
            "balance_cu": round(balance, 2) if balance is not None else None,
            "g4_hours": round(balance / 12.35, 1) if balance is not None else None,
            "h100_hours": round(balance / 18.05, 1) if balance is not None else None,
            "usage_rate": rate,
            "active_assignments": assignments,
            "sessions": sessions,
            "updated_at": time.time(),
            "error": None if (email or balance is not None) else "Unable to query Colab CLI (check `colab login`)",
        }
        with self._lock:
            self._cache = res
            self._last_fetch = time.time()
            return dict(res)


def probe_model_server(port: int) -> Dict[str, Any]:
    """Read-only probe of live model server on 127.0.0.1:<port>."""
    base = f"http://127.0.0.1:{port}"
    out: Dict[str, Any] = {
        "online": False,
        "port": port,
        "model_id": None,
        "max_model_len": None,
        "engine": None,
        "cache_hit_rate_pct": None,
        "kv_usage_pct": None,
        "server_gen_tok_s": None,
        "running_reqs": None,
        "queued_reqs": None,
        "spec_algo": None,
        "kv_dtype": None,
        "hicache": None,
    }
    try:
        with urllib.request.urlopen(f"{base}/v1/models", timeout=1.5) as resp:
            if resp.status == 200:
                payload = json.loads(resp.read().decode("utf-8", errors="replace"))
                items = payload.get("data") or []
                out["online"] = True
                if items and isinstance(items[0], dict):
                    first = items[0]
                    meta = first.get("meta") if isinstance(first.get("meta"), dict) else {}
                    out["model_id"] = first.get("id")
                    out["max_model_len"] = (
                        first.get("max_model_len")
                        or first.get("context_length")
                        or meta.get("n_ctx_train")
                        or meta.get("n_ctx")
                    )
                    owned = str(first.get("owned_by", "")).lower()
                    if "sglang" in owned:
                        out["engine"] = "SGLang"
                    elif "maya" in owned:
                        out["engine"] = "Project Maya"
                    elif "llamacpp" in owned or "n_ctx_train" in meta:
                        out["engine"] = "llama.cpp"
    except Exception:
        return out

    # Optional SGLang /get_server_info
    try:
        with urllib.request.urlopen(f"{base}/get_server_info", timeout=1.0) as resp:
            if resp.status == 200:
                info = json.loads(resp.read().decode("utf-8", errors="replace"))
                if isinstance(info, dict):
                    out["engine"] = "SGLang"
                    out["spec_algo"] = info.get("speculative_algorithm")
                    out["kv_dtype"] = info.get("kv_cache_dtype")
                    out["hicache"] = bool(info.get("enable_hierarchical_cache"))
                    if info.get("context_length") and not out["max_model_len"]:
                        out["max_model_len"] = info.get("context_length")
    except Exception:
        pass

    # Optional /metrics (Project Maya JSON or SGLang/llama.cpp Prometheus text)
    try:
        with urllib.request.urlopen(f"{base}/metrics", timeout=1.0) as resp:
            if resp.status == 200:
                txt = resp.read().decode("utf-8", errors="replace")

                def find_metric(src: str, names: List[str]) -> Optional[float]:
                    for nm in names:
                        m = re.search(rf"^{re.escape(nm)}(?:\{{[^}}]*\}})?\s+([0-9eE.+_-]+)", src, re.M)
                        if m:
                            try:
                                return float(m.group(1))
                            except ValueError:
                                pass
                    return None

                stripped = txt.lstrip()
                if stripped.startswith("{"):
                    m = json.loads(stripped)
                    if isinstance(m, dict) and isinstance(m.get("engine"), dict):
                        out["engine"] = "Project Maya"
                        eng = m["engine"]
                        live = m.get("live") if isinstance(m.get("live"), dict) else {}
                        tiers = m.get("tiers") if isinstance(m.get("tiers"), dict) else {}
                        tnow = tiers.get("now") if isinstance(tiers.get("now"), dict) else {}
                        if not out["max_model_len"]:
                            out["max_model_len"] = eng.get("max_context") or eng.get("context")
                        spec = eng.get("speculation")
                        if isinstance(spec, list) and spec:
                            out["spec_algo"] = ", ".join(str(x) for x in spec)
                        elif eng.get("dflash"):
                            out["spec_algo"] = "DFlash2"
                        elif eng.get("mtp"):
                            out["spec_algo"] = "MTP"
                        if eng.get("kv"):
                            out["kv_dtype"] = str(eng["kv"])
                        if live.get("active") is not None:
                            try:
                                out["running_reqs"] = int(live["active"])
                            except (TypeError, ValueError):
                                pass
                        if live.get("queued") is not None:
                            try:
                                out["queued_reqs"] = int(live["queued"])
                            except (TypeError, ValueError):
                                pass
                        for cand in (live.get("tok_s"), live.get("tok_s_mean"), tnow.get("tok_s")):
                            if isinstance(cand, (int, float)) and not isinstance(cand, bool) and cand > 0:
                                out["server_gen_tok_s"] = round(float(cand), 1)
                                break
                        try:
                            with urllib.request.urlopen(f"{base}/metrics/prometheus", timeout=0.8) as presp:
                                if presp.status == 200:
                                    ptxt = presp.read().decode("utf-8", errors="replace")
                                    prompt_toks = find_metric(ptxt, ["llamacpp:prompt_tokens_total"])
                                    cached_toks = find_metric(ptxt, ["llamacpp:prompt_tokens_cached_total"])
                                    if (
                                        prompt_toks is not None
                                        and cached_toks is not None
                                        and (prompt_toks + cached_toks) > 0
                                    ):
                                        out["cache_hit_rate_pct"] = round(
                                            cached_toks / (prompt_toks + cached_toks) * 100.0, 1
                                        )
                                    if out["server_gen_tok_s"] is None:
                                        gt = find_metric(ptxt, ["llamacpp:predicted_tokens_seconds"])
                                        if gt is not None:
                                            out["server_gen_tok_s"] = round(gt, 1)
                                    if out["running_reqs"] is None:
                                        rr = find_metric(ptxt, ["llamacpp:requests_processing"])
                                        if rr is not None:
                                            out["running_reqs"] = int(rr)
                                    if out["queued_reqs"] is None:
                                        qr = find_metric(ptxt, ["llamacpp:requests_deferred"])
                                        if qr is not None:
                                            out["queued_reqs"] = int(qr)
                        except Exception:
                            pass
                else:
                    chr_val = find_metric(txt, ["sglang:cache_hit_rate"])
                    if chr_val is not None:
                        out["cache_hit_rate_pct"] = round(chr_val * 100.0 if chr_val <= 1.0 else chr_val, 1)

                    kv_val = find_metric(txt, ["sglang:token_usage", "llamacpp:kv_cache_usage_ratio"])
                    if kv_val is not None:
                        out["kv_usage_pct"] = round(kv_val * 100.0 if kv_val <= 1.0 else kv_val, 1)

                    gt = find_metric(txt, ["sglang:gen_throughput", "llamacpp:predicted_tokens_seconds"])
                    if gt is not None:
                        out["server_gen_tok_s"] = round(gt, 1)

                    rr = find_metric(txt, ["sglang:num_running_reqs", "llamacpp:requests_processing"])
                    if rr is not None:
                        out["running_reqs"] = int(rr)

                    qr = find_metric(txt, ["sglang:num_queue_reqs", "llamacpp:requests_deferred"])
                    if qr is not None:
                        out["queued_reqs"] = int(qr)
    except Exception:
        pass

    return out


# ---------------------------------------------------------------------------
# Multi-Stream Burst Runner (live concurrent stream wall & benchmark)
# ---------------------------------------------------------------------------
class BurstRunner:
    def __init__(self, tracker: LiveStreamTracker, logs: LogAndJobManager, hub: EventHub) -> None:
        self.tracker = tracker
        self.logs = logs
        self.hub = hub
        self._lock = threading.Lock()
        self._cancel_event = threading.Event()
        self._running = False
        self._last_result: Optional[Dict[str, Any]] = None

    def is_running(self) -> bool:
        with self._lock:
            return self._running

    def last_result(self) -> Optional[Dict[str, Any]]:
        with self._lock:
            return dict(self._last_result) if self._last_result else None

    def cancel(self) -> bool:
        with self._lock:
            if not self._running:
                return False
            self._cancel_event.set()
            return True

    def start(
        self,
        upstream_port: int,
        model_id: str,
        streams: int = 4,
        max_tokens: int = 256,
        custom_prompt: str = "",
        shared_prefix: bool = True,
    ) -> Dict[str, Any]:
        streams = max(1, min(32, int(streams)))
        max_tokens = max(32, min(2048, int(max_tokens)))
        with self._lock:
            if self._running:
                raise RuntimeError("A burst benchmark is already running")
            self._running = True
            self._cancel_event.clear()

        self.logs.append(
            f"Starting {streams}-stream live burst on 127.0.0.1:{upstream_port} ({model_id}, max_tokens={max_tokens})",
            source="bench",
            level="info",
        )
        self.hub.publish("burst_state", {"running": True, "streams": streams, "max_tokens": max_tokens})

        def _run_one(idx: int) -> Dict[str, Any]:
            prompt = custom_prompt.strip() if custom_prompt.strip() else BURST_PROMPTS[idx % len(BURST_PROMPTS)]
            if custom_prompt.strip() and streams > 1:
                title = f"[#{idx + 1}] {prompt}"
            else:
                title = prompt
            sid = self.tracker.start_stream(
                title=title,
                model=model_id,
                source="burst",
                api_format="openai",
                max_tokens=max_tokens,
            )
            msgs: List[Dict[str, str]] = []
            if shared_prefix:
                msgs.append(
                    {
                        "role": "system",
                        "content": (
                            "You are a fast, concise technical writer and coding assistant running inside colab-serve. "
                            "Write clear, structured prose or code directly without filler. "
                        )
                        * 6,
                    }
                )
            msgs.append({"role": "user", "content": prompt})
            body = json.dumps(
                {
                    "model": model_id,
                    "messages": msgs,
                    "max_tokens": max_tokens,
                    "temperature": 0.9,
                    "top_p": 0.95,
                    "stream": True,
                    "stream_options": {"include_usage": True},
                }
            ).encode("utf-8")

            conn: Optional[http.client.HTTPConnection] = None
            t0 = time.perf_counter()
            first_t: Optional[float] = None
            tokens = 0
            cached_tok: Optional[int] = None
            prompt_tok: Optional[int] = None
            try:
                conn = http.client.HTTPConnection("127.0.0.1", upstream_port, timeout=120)
                conn.request(
                    "POST",
                    "/v1/chat/completions",
                    body=body,
                    headers={
                        "Content-Type": "application/json",
                        "Authorization": "Bearer sk-local",
                    },
                )
                resp = conn.getresponse()
                if resp.status != 200:
                    err_txt = resp.read(500).decode("utf-8", errors="replace")
                    raise RuntimeError(f"HTTP {resp.status}: {err_txt[:180]}")
                while not self._cancel_event.is_set():
                    raw_line = resp.readline()
                    if not raw_line:
                        break
                    line = raw_line.decode("utf-8", errors="replace").strip()
                    if not line.startswith("data:"):
                        continue
                    data_str = line[5:].strip()
                    if data_str == "[DONE]":
                        break
                    try:
                        ev = json.loads(data_str)
                    except Exception:
                        continue
                    usage = ev.get("usage")
                    if isinstance(usage, dict):
                        pt = usage.get("prompt_tokens")
                        ct = usage.get("completion_tokens")
                        det = usage.get("prompt_tokens_details") or {}
                        cd = det.get("cached_tokens") if isinstance(det, dict) else None
                        if pt is not None:
                            prompt_tok = int(pt)
                        if cd is not None:
                            cached_tok = int(cd)
                        if ct is not None:
                            tokens = max(tokens, int(ct))
                        self.tracker.record_usage(sid, pt, ct, cd)
                    choices = ev.get("choices") or []
                    if choices:
                        delta = choices[0].get("delta") or {}
                        c_txt = delta.get("content") or ""
                        r_txt = delta.get("reasoning_content") or delta.get("reasoning") or ""
                        if c_txt or r_txt:
                            if first_t is None:
                                first_t = time.perf_counter()
                            tokens += 1
                            self.tracker.record_delta(sid, content_delta=c_txt, reasoning_delta=r_txt, delta_tokens=1, model=ev.get("model"))
                if self._cancel_event.is_set():
                    self.tracker.finish_stream(sid, error="cancelled")
                    return {"ok": False, "error": "cancelled"}
                self.tracker.finish_stream(sid)
                t1 = time.perf_counter()
                ttft_ms = ((first_t - t0) * 1000.0) if first_t else ((t1 - t0) * 1000.0)
                decode_s = max(1e-6, t1 - (first_t or t0))
                tps = (max(0, tokens - 1) / decode_s) if tokens > 1 else (tokens / max(1e-6, t1 - t0))
                return {
                    "ok": True,
                    "ttft_ms": ttft_ms,
                    "tps": tps,
                    "tokens": tokens,
                    "prompt_tokens": prompt_tok,
                    "cached_tokens": cached_tok,
                }
            except Exception as exc:
                self.tracker.finish_stream(sid, error=str(exc))
                return {"ok": False, "error": str(exc)}
            finally:
                if conn:
                    try:
                        conn.close()
                    except Exception:
                        pass

        def _orchestrate() -> None:
            t_wall0 = time.perf_counter()
            results: List[Dict[str, Any]] = []
            try:
                with concurrent.futures.ThreadPoolExecutor(max_workers=streams) as ex:
                    futs = [ex.submit(_run_one, i) for i in range(streams)]
                    for f in concurrent.futures.as_completed(futs):
                        results.append(f.result())
            finally:
                wall_s = max(1e-6, time.perf_counter() - t_wall0)
                good = [r for r in results if r.get("ok")]
                ttfts = sorted(r["ttft_ms"] for r in good)
                tot_toks = sum(r["tokens"] for r in good)
                agg_tps = round(tot_toks / wall_s, 1) if good else 0.0
                avg_tps = round(sum(r["tps"] for r in good) / len(good), 1) if good else 0.0
                med_ttft = round(ttfts[len(ttfts) // 2], 0) if ttfts else None
                p95_ttft = round(ttfts[min(len(ttfts) - 1, int(len(ttfts) * 0.95))], 0) if ttfts else None
                pt_sum = sum(r["prompt_tokens"] for r in good if r.get("prompt_tokens"))
                cd_sum = sum(r["cached_tokens"] for r in good if r.get("cached_tokens") is not None)
                cache_pct = round((cd_sum / pt_sum) * 100.0, 1) if pt_sum > 0 else None

                summary = {
                    "ok_count": len(good),
                    "total_count": streams,
                    "aggregate_tok_s": agg_tps,
                    "avg_stream_tok_s": avg_tps,
                    "total_tokens": tot_toks,
                    "median_ttft_ms": med_ttft,
                    "p95_ttft_ms": p95_ttft,
                    "cache_hit_pct": cache_pct,
                    "wall_s": round(wall_s, 2),
                    "model_id": model_id,
                    "finished_at": time.time(),
                }
                with self._lock:
                    self._running = False
                    self._last_result = summary
                self.logs.append(
                    f"Burst complete ({len(good)}/{streams} OK): aggregate={agg_tps} tok/s, avg={avg_tps} tok/s/stream, med TTFT={med_ttft}ms, wall={wall_s:.2f}s",
                    source="bench",
                    level="success" if len(good) == streams else "warning",
                )
                self.hub.publish("burst_state", {"running": False, "result": summary})

        threading.Thread(target=_orchestrate, daemon=True).start()
        return {"running": True, "streams": streams, "max_tokens": max_tokens}


# ---------------------------------------------------------------------------
# Transparent HTTP/SSE Tap Proxy (captures real pi / Claude Code / SDK streams)
# ---------------------------------------------------------------------------
def extract_prompt_title(req_json: Dict[str, Any]) -> str:
    msgs = req_json.get("messages")
    if isinstance(msgs, list):
        for m in reversed(msgs):
            if not isinstance(m, dict):
                continue
            if m.get("role") == "user":
                content = m.get("content")
                if isinstance(content, str) and content.strip():
                    return content.strip()
                if isinstance(content, list):
                    for blk in content:
                        if isinstance(blk, dict) and blk.get("type") == "text" and blk.get("text"):
                            return str(blk["text"]).strip()
    prompt = req_json.get("prompt")
    if isinstance(prompt, str) and prompt.strip():
        return prompt.strip()
    return "API stream"


class TapProxyState:
    def __init__(
        self,
        tap_port: int,
        upstream_port: int,
        mode: str,
        web_port: int = 18101,
        state_file: Optional[Path] = None,
    ) -> None:
        self.tap_port = tap_port
        self.upstream_port = upstream_port
        self.mode = mode  # "primary" (bound on LOCAL_PORT -> upstream) | "secondary" (attached)
        self.web_port = web_port
        self.state_file = state_file
        self.server: Optional[http.server.ThreadingHTTPServer] = None


def _extract_anthropic_usage(u: Dict[str, Any]) -> Tuple[Optional[int], Optional[int], Optional[int]]:
    """Return (total_prompt_tokens, completion_tokens, cached_tokens) from Anthropic usage dict."""
    raw_in = u.get("input_tokens")
    cache_read = u.get("cache_read_input_tokens")
    cache_create = u.get("cache_creation_input_tokens")
    total_prompt: Optional[int] = None
    if raw_in is not None or cache_read is not None or cache_create is not None:
        total_prompt = max(0, int(raw_in or 0)) + max(0, int(cache_read or 0)) + max(0, int(cache_create or 0))
    cached = max(0, int(cache_read)) if cache_read is not None else None
    out = max(0, int(u["output_tokens"])) if u.get("output_tokens") is not None else None
    return total_prompt, out, cached


def make_tap_proxy_handler(
    state: TapProxyState,
    tracker: LiveStreamTracker,
    fallback_model_fn: Optional[Any] = None,
):
    HOP_BY_HOP = {
        "connection",
        "keep-alive",
        "proxy-authenticate",
        "proxy-authorization",
        "te",
        "trailers",
        "transfer-encoding",
        "upgrade",
        "host",
        "content-length",
    }

    class TapProxyHandler(http.server.BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt: str, *args: Any) -> None:
            return

        def _handle(self) -> None:
            method = self.command
            path = self.path
            if method == "GET" and path.split("?", 1)[0] == "/_colab_serve_tap":
                payload = json.dumps(
                    {
                        "colab_serve_tap": True,
                        "mode": state.mode,
                        "tap_port": state.tap_port,
                        "upstream_port": state.upstream_port,
                        "web_port": state.web_port,
                        "pid": os.getpid(),
                    }
                ).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", str(len(payload)))
                self.send_header("Connection", "close")
                self.end_headers()
                self.close_connection = True
                self.wfile.write(payload)
                return

            req_len = int(self.headers.get("Content-Length", "0") or "0")
            body = self.rfile.read(req_len) if req_len > 0 else b""

            # Inspect request if it's an LLM generation endpoint
            is_openai_chat = path.startswith("/v1/chat/completions") or path.startswith("/v1/completions")
            is_anthropic_msg = path.startswith("/v1/messages")
            track_sid: Optional[str] = None
            req_stream = False
            req_model = ""
            if method == "POST" and (is_openai_chat or is_anthropic_msg) and body:
                try:
                    rj = json.loads(body.decode("utf-8", errors="replace"))
                    if isinstance(rj, dict):
                        req_stream = bool(rj.get("stream"))
                        req_model = str(rj.get("model") or "").strip()
                        if not req_model and callable(fallback_model_fn):
                            req_model = str(fallback_model_fn() or "").strip()
                        max_t = rj.get("max_tokens") or rj.get("max_completion_tokens")
                        max_t_int = int(max_t) if isinstance(max_t, int) and max_t > 0 else None
                        track_sid = tracker.start_stream(
                            title=extract_prompt_title(rj),
                            model=req_model,
                            source="client",
                            api_format="anthropic" if is_anthropic_msg else "openai",
                            max_tokens=max_t_int,
                        )
                except Exception:
                    pass

            fwd_headers = {}
            for k, v in self.headers.items():
                if k.lower() in HOP_BY_HOP:
                    continue
                fwd_headers[k] = v
            if body:
                fwd_headers["Content-Length"] = str(len(body))
            fwd_headers["Connection"] = "close"

            conn: Optional[http.client.HTTPConnection] = None
            try:
                conn = http.client.HTTPConnection("127.0.0.1", state.upstream_port, timeout=600)
                conn.connect()
                if conn.sock:
                    try:
                        conn.sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
                    except OSError:
                        pass
                conn.request(method, path, body=body if body else None, headers=fwd_headers)
                resp = conn.getresponse()

                content_type = resp.getheader("Content-Type", "")
                is_sse = "text/event-stream" in content_type.lower() or req_stream

                if is_sse and resp.status == 200:
                    self.send_response(resp.status, resp.reason)
                    for hk, hv in resp.getheaders():
                        if hk.lower() in HOP_BY_HOP:
                            continue
                        self.send_header(hk, hv)
                    self.send_header("Cache-Control", "no-cache")
                    self.send_header("Connection", "close")
                    self.end_headers()
                    self.close_connection = True

                    try:
                        self.connection.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
                    except OSError:
                        pass

                    buf = b""
                    while True:
                        chunk = resp.read1(4096) if hasattr(resp, "read1") else resp.read(1024)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        self.wfile.flush()

                        if track_sid:
                            buf += chunk
                            while b"\n" in buf:
                                raw_line, buf = buf.split(b"\n", 1)
                                line = raw_line.decode("utf-8", errors="replace").strip()
                                if not line.startswith("data:"):
                                    continue
                                payload_s = line[5:].strip()
                                if not payload_s or payload_s == "[DONE]":
                                    continue
                                try:
                                    ev = json.loads(payload_s)
                                except Exception:
                                    continue
                                if is_openai_chat:
                                    usage = ev.get("usage")
                                    if isinstance(usage, dict):
                                        det = usage.get("prompt_tokens_details") or {}
                                        cached = det.get("cached_tokens") if isinstance(det, dict) else None
                                        if cached is None:
                                            cached = usage.get("cached_tokens")
                                        tracker.record_usage(
                                            track_sid,
                                            usage.get("prompt_tokens"),
                                            usage.get("completion_tokens"),
                                            cached,
                                            model=ev.get("model"),
                                        )
                                    choices = ev.get("choices") or []
                                    if choices:
                                        delta = choices[0].get("delta") or {}
                                        c_txt = delta.get("content") or choices[0].get("text") or ""
                                        r_txt = delta.get("reasoning_content") or delta.get("reasoning") or ""
                                        if c_txt or r_txt:
                                            tracker.record_delta(
                                                track_sid,
                                                content_delta=c_txt,
                                                reasoning_delta=r_txt,
                                                delta_tokens=1,
                                                model=ev.get("model"),
                                            )
                                elif is_anthropic_msg:
                                    etype = ev.get("type")
                                    if etype == "message_start":
                                        msg_obj = ev.get("message") or {}
                                        u = msg_obj.get("usage") or {}
                                        pt, ot, ct = _extract_anthropic_usage(u)
                                        tracker.record_usage(
                                            track_sid,
                                            pt,
                                            ot,
                                            ct,
                                            model=msg_obj.get("model"),
                                        )
                                    elif etype == "content_block_delta":
                                        d = ev.get("delta") or {}
                                        if d.get("type") == "text_delta" and d.get("text"):
                                            tracker.record_delta(track_sid, content_delta=d["text"], delta_tokens=1)
                                        elif d.get("type") == "thinking_delta" and d.get("thinking"):
                                            tracker.record_delta(track_sid, reasoning_delta=d["thinking"], delta_tokens=1)
                                    elif etype == "message_delta":
                                        u = ev.get("usage") or {}
                                        pt, ot, ct = _extract_anthropic_usage(u)
                                        if pt is not None or ot is not None or ct is not None:
                                            tracker.record_usage(track_sid, pt, ot, ct)
                    if track_sid:
                        tracker.finish_stream(track_sid)
                else:
                    resp_body = resp.read()
                    self.send_response(resp.status, resp.reason)
                    for hk, hv in resp.getheaders():
                        if hk.lower() in HOP_BY_HOP:
                            continue
                        self.send_header(hk, hv)
                    self.send_header("Content-Length", str(len(resp_body)))
                    self.send_header("Connection", "close")
                    self.end_headers()
                    self.close_connection = True
                    if resp_body:
                        self.wfile.write(resp_body)
                        self.wfile.flush()

                    if track_sid:
                        if resp.status == 200:
                            try:
                                rj = json.loads(resp_body.decode("utf-8", errors="replace"))
                                if is_openai_chat:
                                    u = rj.get("usage") or {}
                                    det = u.get("prompt_tokens_details") or {}
                                    cached = det.get("cached_tokens") if isinstance(det, dict) else None
                                    if cached is None:
                                        cached = u.get("cached_tokens")
                                    choices = rj.get("choices") or []
                                    msg = choices[0].get("message") or {} if choices else {}
                                    tracker.record_delta(
                                        track_sid,
                                        content_delta=msg.get("content") or "",
                                        reasoning_delta=msg.get("reasoning_content") or "",
                                        delta_tokens=int(u.get("completion_tokens") or 1),
                                        model=rj.get("model"),
                                    )
                                    tracker.record_usage(
                                        track_sid,
                                        u.get("prompt_tokens"),
                                        u.get("completion_tokens"),
                                        cached,
                                        model=rj.get("model"),
                                    )
                                elif is_anthropic_msg:
                                    u = rj.get("usage") or {}
                                    pt, ot, ct = _extract_anthropic_usage(u)
                                    txt = ""
                                    for blk in rj.get("content") or []:
                                        if isinstance(blk, dict) and blk.get("type") == "text":
                                            txt += blk.get("text") or ""
                                    tracker.record_delta(
                                        track_sid,
                                        content_delta=txt,
                                        delta_tokens=int(ot or 1),
                                        model=rj.get("model"),
                                    )
                                    tracker.record_usage(
                                        track_sid,
                                        pt,
                                        ot,
                                        ct,
                                        model=rj.get("model"),
                                    )
                            except Exception:
                                pass
                            tracker.finish_stream(track_sid)
                        else:
                            tracker.finish_stream(track_sid, error=f"HTTP {resp.status}")
            except Exception as exc:
                if track_sid:
                    tracker.finish_stream(track_sid, error=str(exc))
                err_payload = json.dumps(
                    {
                        "error": {
                            "message": f"colab-serve upstream (127.0.0.1:{state.upstream_port}) unreachable: {exc}",
                            "type": "upstream_unavailable",
                        }
                    }
                ).encode("utf-8")
                try:
                    self.send_response(502)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(err_payload)))
                    self.send_header("Connection", "close")
                    self.end_headers()
                    self.wfile.write(err_payload)
                except Exception:
                    pass
            finally:
                if conn:
                    try:
                        conn.close()
                    except Exception:
                        pass

        def do_GET(self) -> None:
            self._handle()

        def do_POST(self) -> None:
            self._handle()

        def do_PUT(self) -> None:
            self._handle()

        def do_DELETE(self) -> None:
            self._handle()

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, x-api-key, anthropic-version")
            self.send_header("Content-Length", "0")
            self.send_header("Connection", "close")
            self.end_headers()

    return TapProxyHandler


class ReusableThreadingHTTPServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


# ---------------------------------------------------------------------------
# Standalone GPU Machine Allocator (with backoff retry + desktop/SSE notify)
# ---------------------------------------------------------------------------
def notify_desktop(title: str, body: str, sound: str = "Glass", enabled: bool = True) -> None:
    if not enabled or os.environ.get("COLAB_NOTIFY") == "0":
        return
    if sys.platform != "darwin":
        return
    sound_name = os.environ.get("COLAB_NOTIFY_SOUND") or sound
    try:
        tn = shutil.which("terminal-notifier")
        if tn:
            subprocess.Popen(
                [tn, "-title", title, "-message", body, "-sound", sound_name],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return
        osa = shutil.which("osascript")
        if osa:
            subprocess.Popen(
                [
                    osa,
                    "-e",
                    "on run argv",
                    "-e",
                    "display notification (item 2 of argv) with title (item 1 of argv) sound name (item 3 of argv)",
                    "-e",
                    "end run",
                    "--",
                    title,
                    body,
                    sound_name,
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
    except Exception:
        pass


class MachineAllocator:
    BASE_DELAYS = [10, 12, 15, 18, 22]

    def __init__(
        self,
        colab: ColabInspector,
        logs: LogAndJobManager,
        hub: EventHub,
    ) -> None:
        self.colab = colab
        self.logs = logs
        self.hub = hub
        self._lock = threading.Lock()
        self._cancel = threading.Event()
        self._active_proc: Optional[subprocess.Popen] = None
        self._state: Dict[str, Any] = self._idle_state()

    def _idle_state(self) -> Dict[str, Any]:
        return {
            "status": "idle",  # idle | searching | found | error | cancelled
            "session": None,
            "gpu_pref": None,
            "candidates": [],
            "current_gpu": None,
            "allocated_gpu": None,
            "cycle": 0,
            "retry_in_s": None,
            "message": "",
            "started_at": None,
            "finished_at": None,
            "elapsed_s": 0.0,
            "error": None,
        }

    def state(self) -> Dict[str, Any]:
        with self._lock:
            st = dict(self._state)
            if st["status"] == "searching" and st["started_at"]:
                st["elapsed_s"] = round(time.time() - st["started_at"], 1)
            return st

    def _emit(self, **updates: Any) -> Dict[str, Any]:
        with self._lock:
            self._state.update(updates)
            if self._state["started_at"]:
                end = self._state["finished_at"] or time.time()
                self._state["elapsed_s"] = round(max(0.0, end - self._state["started_at"]), 1)
            snap = dict(self._state)
        self.hub.publish("allocate_state", snap)
        return snap

    def dismiss(self) -> Dict[str, Any]:
        with self._lock:
            if self._state["status"] == "searching":
                return dict(self._state)
            self._state = self._idle_state()
            snap = dict(self._state)
        self.hub.publish("allocate_state", snap)
        return snap

    def cancel(self) -> bool:
        with self._lock:
            if self._state["status"] != "searching":
                return False
            self._cancel.set()
            proc = self._active_proc
        if proc is not None and proc.poll() is None:
            try:
                proc.terminate()
            except Exception:
                pass
        self.logs.append("Cancelling GPU machine search...", source="allocate", level="warning")
        return True

    def start(
        self,
        gpu_pref: str = "G4",
        session: str = "colab-g4",
        gpu_order: str = "G4 H100",
        wait: bool = True,
        notify: bool = True,
    ) -> Dict[str, Any]:
        if not self.colab.colab_bin:
            raise RuntimeError("google-colab-cli not installed or not found on PATH")
        sess = session.strip() or "colab-g4"
        if not re.fullmatch(r"[A-Za-z0-9._-]{1,64}", sess):
            raise ValueError("Invalid session name")

        gp_low = gpu_pref.strip().lower()
        gmap = {"auto": "auto", "g4": "G4", "h100": "H100", "a100": "A100"}
        if gp_low not in gmap:
            raise ValueError("Invalid GPU target (expected: G4, H100, A100, or auto)")
        norm_gpu = gmap[gp_low]

        if norm_gpu == "auto":
            candidates = [t.upper() for t in gpu_order.split() if t.upper() in ("G4", "H100", "A100")]
            if not candidates:
                candidates = ["G4", "H100"]
        else:
            candidates = [norm_gpu]

        with self._lock:
            if self._state["status"] == "searching":
                raise RuntimeError(f"Already searching for a GPU machine ({self._state['session']})")
            self._cancel.clear()
            self._state = {
                "status": "searching",
                "session": sess,
                "gpu_pref": norm_gpu,
                "candidates": list(candidates),
                "current_gpu": candidates[0],
                "allocated_gpu": None,
                "cycle": 1,
                "retry_in_s": None,
                "message": f"Checking active Colab sessions for '{sess}'...",
                "started_at": time.time(),
                "finished_at": None,
                "elapsed_s": 0.0,
                "error": None,
            }
            initial = dict(self._state)

        self.logs.append(
            f"Starting GPU machine search for session '{sess}' ({' -> '.join(candidates)})",
            source="allocate",
            level="info",
        )
        self.hub.publish("allocate_state", initial)

        def _run_assign(target_gpu: str) -> Tuple[int, str]:
            assert self.colab.colab_bin is not None
            cmd = [self.colab.colab_bin, "new", "-s", sess, "--gpu", target_gpu]
            if target_gpu == "A100":
                cmd.append("--high-mem")
            env = dict(os.environ)
            env["COLAB_CLI_ASSIGN_RETRIES"] = "0"
            env["COLAB_CLI_REQUEST_TIMEOUT"] = os.environ.get("COLAB_CLI_REQUEST_TIMEOUT", "35")
            proc = subprocess.Popen(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                env=env,
            )
            with self._lock:
                self._active_proc = proc
            out_chunks: List[str] = []
            try:
                assert proc.stdout is not None
                for line in proc.stdout:
                    out_chunks.append(line)
                rc = proc.wait()
                return rc, "".join(out_chunks)
            finally:
                with self._lock:
                    if self._active_proc is proc:
                        self._active_proc = None

        def _worker() -> None:
            try:
                # 1. Reuse existing active session if already running
                st_rc, st_out = self.colab._run_colab(["status", "-s", sess], timeout=12.0)
                if st_rc == 0 and not re.search(r"not found|no active sessions|does not exist", st_out, re.I):
                    hw_m = re.search(r"Hardware:\s*([A-Za-z0-9]+)", st_out)
                    found_gpu = hw_m.group(1) if hw_m else candidates[0]
                    self.logs.append(
                        f"Session '{sess}' ({found_gpu}) is already active!",
                        source="allocate",
                        level="success",
                    )
                    notify_desktop(
                        f"Colab {found_gpu} Ready",
                        f"Session '{sess}' is already active and ready",
                        "Glass",
                        notify,
                    )
                    self.colab.fetch(force=True)
                    self._emit(
                        status="found",
                        allocated_gpu=found_gpu,
                        current_gpu=found_gpu,
                        retry_in_s=None,
                        finished_at=time.time(),
                        message=f"Colab {found_gpu} session '{sess}' is already active and ready.",
                    )
                    return

                active_cands = list(candidates)
                cycle = 1
                max_cap = int(os.environ.get("COLAB_WAIT_CAP", "25") or "25")
                custom_base = os.environ.get("COLAB_RETRY_BASE", "")

                while not self._cancel.is_set():
                    next_cands: List[str] = []
                    had_retryable = False

                    for gpu in active_cands:
                        if self._cancel.is_set():
                            break
                        self._emit(
                            cycle=cycle,
                            current_gpu=gpu,
                            candidates=list(active_cands),
                            retry_in_s=None,
                            message=f"Requesting Colab {gpu} (cycle #{cycle})...",
                        )
                        self.logs.append(f"Requesting Colab {gpu} for '{sess}' (cycle #{cycle})...", source="allocate")
                        rc, out = _run_assign(gpu)
                        if self._cancel.is_set():
                            break

                        clean_err = re.sub(r"\s+", " ", out).strip()
                        if rc == 0 and not re.search(
                            r"Error:|Traceback|Service Unavailable|Allocation refused|Backend rejected",
                            out,
                            re.I,
                        ):
                            self.logs.append(
                                f"Allocated Colab {gpu} session '{sess}' on cycle #{cycle}!",
                                source="allocate",
                                level="success",
                            )
                            notify_desktop(
                                f"Colab {gpu} Machine Found",
                                f"Session '{sess}' allocated on cycle #{cycle} — ready to launch a model",
                                "Glass",
                                notify,
                            )
                            self.colab.fetch(force=True)
                            self._emit(
                                status="found",
                                allocated_gpu=gpu,
                                current_gpu=gpu,
                                cycle=cycle,
                                retry_in_s=None,
                                finished_at=time.time(),
                                message=f"Allocated Colab {gpu} session '{sess}' (cycle #{cycle}). Ready to launch a model.",
                            )
                            return

                        # Fatal auth/quota/rate-limit -> hard stop
                        if re.search(
                            r"TooManyAssignmentsError|Too Many Requests|Unauthorized|Forbidden|invalid_grant|token.*expired|HTTP[^0-9]*(401|403|429)",
                            clean_err,
                            re.I,
                        ):
                            err_msg = clean_err[:240] or "Colab rejected allocation (auth/quota/rate limit)"
                            self.logs.append(f"Allocation rejected (hard stop): {err_msg}", source="allocate", level="error")
                            notify_desktop("Colab Allocation Failed", f"{sess}: {err_msg[:90]}", "Basso", notify)
                            self._emit(
                                status="error",
                                finished_at=time.time(),
                                retry_in_s=None,
                                error=err_msg,
                                message="Allocation rejected by Colab (auth/quota/rate limit).",
                            )
                            return

                        # Entitlement/unsupported GPU -> skip if others remain
                        if re.search(
                            r"Backend rejected|not entitled|no quota|insufficient|Allocation refused|precondition failed",
                            clean_err,
                            re.I,
                        ):
                            if len(active_cands) > 1:
                                self.logs.append(f"{gpu} unentitled/rejected — skipping to next candidate", source="allocate", level="warning")
                                continue
                            err_msg = clean_err[:240] or f"{gpu} rejected by Colab"
                            self.logs.append(f"Allocation failed for {gpu}: {err_msg}", source="allocate", level="error")
                            notify_desktop("Colab Allocation Failed", f"{sess}: {gpu} rejected", "Basso", notify)
                            self._emit(
                                status="error",
                                finished_at=time.time(),
                                retry_in_s=None,
                                error=err_msg,
                                message=f"Colab rejected {gpu} allocation.",
                            )
                            return

                        # Retryable capacity / timeout
                        if wait and re.search(
                            r"Service\s*Unavailable|503|502|504|ReadTimeout|timed out|Temporary|capacity|Resource\s*Exhausted",
                            clean_err,
                            re.I,
                        ):
                            had_retryable = True
                            next_cands.append(gpu)
                            self.logs.append(f"{gpu} busy (503/capacity) on cycle #{cycle}", source="allocate", level="warning")
                            if len(active_cands) > 1:
                                self._cancel.wait(1.5)
                            continue

                        err_msg = clean_err[:240] or f"Failed to allocate {gpu} (exit={rc})"
                        self.logs.append(f"Allocation failed for {gpu}: {err_msg}", source="allocate", level="error")
                        notify_desktop("Colab Allocation Failed", f"{sess}: failed to create {gpu}", "Basso", notify)
                        self._emit(
                            status="error",
                            finished_at=time.time(),
                            retry_in_s=None,
                            error=err_msg,
                            message=f"Failed to allocate {gpu}.",
                        )
                        return

                    if self._cancel.is_set():
                        break

                    if not next_cands or not had_retryable:
                        err_msg = "No eligible GPU candidates remaining."
                        self.logs.append(err_msg, source="allocate", level="error")
                        self._emit(
                            status="error",
                            finished_at=time.time(),
                            retry_in_s=None,
                            error=err_msg,
                            message=err_msg,
                        )
                        return

                    active_cands = next_cands
                    if custom_base.isdigit():
                        delay = int(custom_base)
                    else:
                        idx = min(cycle - 1, len(self.BASE_DELAYS) - 1)
                        delay = self.BASE_DELAYS[idx]
                        if delay >= 8:
                            delay += random.randint(-2, 2)
                    delay = max(3, min(max_cap, delay))

                    cycle += 1
                    lbl = "/".join(active_cands)
                    for rem in range(delay, 0, -1):
                        if self._cancel.is_set():
                            break
                        self._emit(
                            cycle=cycle,
                            candidates=list(active_cands),
                            retry_in_s=rem,
                            message=f"{lbl} busy — next check (#{cycle}) in {rem}s...",
                        )
                        if self._cancel.wait(1.0):
                            break

                if self._cancel.is_set():
                    self.logs.append("GPU machine search cancelled.", source="allocate", level="warning")
                    self._emit(
                        status="cancelled",
                        finished_at=time.time(),
                        retry_in_s=None,
                        message="Machine search cancelled.",
                    )
            except Exception as exc:
                self.logs.append(f"Allocator error: {exc}", source="allocate", level="error")
                self._emit(
                    status="error",
                    finished_at=time.time(),
                    retry_in_s=None,
                    error=str(exc),
                    message=f"Allocator error: {exc}",
                )

        threading.Thread(target=_worker, daemon=True).start()
        return initial


# ---------------------------------------------------------------------------
# Main Dashboard Application State & HTTP Handler
# ---------------------------------------------------------------------------
class DashboardApp:
    def __init__(self, config_path: Path, api_port: int, web_port: int) -> None:
        self.settings = SettingsStore(config_path)
        self.usage = TokenUsageStore(config_path.parent / "usage.json")
        self.hub = EventHub()
        self.tracker = LiveStreamTracker(self.hub, usage=self.usage)
        self.logs = LogAndJobManager(self.hub)
        self.colab = ColabInspector(find_colab_bin())
        self.allocator = MachineAllocator(self.colab, self.logs, self.hub)
        self.burst = BurstRunner(self.tracker, self.logs, self.hub)
        self.web_port = web_port
        self.api_port = api_port
        self.tap_state: Optional[TapProxyState] = None
        self._telemetry_cache: Dict[str, Any] = probe_model_server(api_port)
        self._stop_event = threading.Event()

    def _current_model_id(self) -> Optional[str]:
        return self._telemetry_cache.get("model_id")

    def start_tap_proxy(self) -> None:
        """Start transparent tap proxy on api_port if free, else attach on api_port+2."""
        if not is_port_open(self.api_port):
            upstream = self.api_port + 90
            state_file = Path(f"/tmp/colab-dashboard-tap-{self.api_port}.json")
            state = TapProxyState(
                tap_port=self.api_port,
                upstream_port=upstream,
                mode="primary",
                web_port=self.web_port,
                state_file=state_file,
            )
            try:
                srv = ReusableThreadingHTTPServer(
                    ("127.0.0.1", self.api_port),
                    make_tap_proxy_handler(state, self.tracker, fallback_model_fn=self._current_model_id),
                )
                state.server = srv
                self.tap_state = state
                try:
                    state_file.write_text(
                        json.dumps(
                            {
                                "colab_serve_tap": True,
                                "mode": "primary",
                                "tap_port": self.api_port,
                                "upstream_port": upstream,
                                "web_port": self.web_port,
                                "pid": os.getpid(),
                            }
                        )
                        + "\n",
                        encoding="utf-8",
                    )
                except OSError:
                    pass
                threading.Thread(target=srv.serve_forever, daemon=True).start()
                self.logs.append(
                    f"Tap proxy listening on 127.0.0.1:{self.api_port} -> upstream 127.0.0.1:{upstream} (all client streams captured live)",
                    source="proxy",
                    level="success",
                )
                return
            except OSError:
                pass

        # Existing tunnel already owns api_port: attach read-only + bind secondary tap proxy on api_port + 2
        sec_port = self.api_port + 2
        if not is_port_open(sec_port):
            state = TapProxyState(
                tap_port=sec_port,
                upstream_port=self.api_port,
                mode="secondary",
                web_port=self.web_port,
            )
            try:
                srv = ReusableThreadingHTTPServer(
                    ("127.0.0.1", sec_port),
                    make_tap_proxy_handler(state, self.tracker, fallback_model_fn=self._current_model_id),
                )
                state.server = srv
                self.tap_state = state
                threading.Thread(target=srv.serve_forever, daemon=True).start()
                self.logs.append(
                    f"Attached to live tunnel on 127.0.0.1:{self.api_port} (secondary live-tap proxy on 127.0.0.1:{sec_port})",
                    source="proxy",
                    level="info",
                )
                return
            except OSError:
                pass
        self.tap_state = TapProxyState(
            tap_port=self.api_port,
            upstream_port=self.api_port,
            mode="direct",
            web_port=self.web_port,
        )

    def effective_upstream_port(self) -> int:
        if self.tap_state:
            return self.tap_state.upstream_port
        return self.api_port

    def effective_tunnel_target_port(self) -> int:
        """Port that tunnel.sh should bind locally so traffic flows through our tap proxy."""
        if self.tap_state and self.tap_state.mode == "primary":
            return self.tap_state.upstream_port
        return self.api_port

    def start_background_loops(self) -> None:
        def _stream_ticker() -> None:
            while not self._stop_event.is_set():
                time.sleep(0.15)
                snap = self.tracker.snapshot(tick_sparkline=True)
                dirty = self.tracker.pop_dirty()
                if dirty or snap["active_streams"] > 0:
                    self.hub.publish("streams_tick", snap)
                if self.usage.pop_dirty():
                    self.hub.publish("usage_tick", self.usage.snapshot())
                self.usage.flush(force=False)

        def _telemetry_ticker() -> None:
            while not self._stop_event.is_set():
                tel = probe_model_server(self.effective_upstream_port())
                self._telemetry_cache = tel
                self.hub.publish(
                    "telemetry_tick",
                    {
                        "server": tel,
                        "proxy": self.proxy_info(),
                        "job": self.logs.get_job(),
                        "allocator": self.allocator.state(),
                        "burst_running": self.burst.is_running(),
                    },
                )
                time.sleep(2.5)

        threading.Thread(target=_stream_ticker, daemon=True).start()
        threading.Thread(target=_telemetry_ticker, daemon=True).start()

    def proxy_info(self) -> Dict[str, Any]:
        if not self.tap_state:
            return {"mode": "direct", "tap_port": self.api_port, "upstream_port": self.api_port, "client_port": self.api_port}
        return {
            "mode": self.tap_state.mode,
            "tap_port": self.tap_state.tap_port,
            "upstream_port": self.tap_state.upstream_port,
            "client_port": self.api_port,
        }

    def overview_payload(self, force_colab: bool = False) -> Dict[str, Any]:
        raw_settings, err = self.settings.read_raw()
        eff_global = {**GLOBAL_DEFAULTS, **raw_settings.get("global", {})}
        colab_info = self.colab.fetch(force=force_colab)
        return {
            "colab": colab_info,
            "server": self._telemetry_cache,
            "proxy": self.proxy_info(),
            "job": self.logs.get_job(),
            "allocator": self.allocator.state(),
            "burst_running": self.burst.is_running(),
            "last_burst": self.burst.last_result(),
            "settings_path": display_path(self.settings.path),
            "settings_error": err,
            "effective_global": eff_global,
            "ui": raw_settings.get("ui", {}),
            "saved_models": sorted(raw_settings.get("models", {}).keys()),
            "catalog": MODEL_CATALOG,
            "streams": self.tracker.snapshot(tick_sparkline=False),
            "usage": self.usage.snapshot(),
        }

    def build_launch_cmd(self, body: Dict[str, Any]) -> List[str]:
        family = str(body.get("model") or "qwen4-nvfp4")
        if family not in ("qwen4-nvfp4", "qwen4", "glm53", "ds41"):
            raise ValueError(f"Unsupported model: {family}")

        cmd = [str(SCRIPT_DIR / "start.sh"), family, "--bg", "--port", str(self.api_port)]

        if body.get("dry_run"):
            cmd.append("--dry-run")
        if body.get("no_preset"):
            cmd.append("--no-preset")
        if body.get("session"):
            sess = str(body["session"]).strip()
            if not re.fullmatch(r"[A-Za-z0-9._-]{1,64}", sess):
                raise ValueError("Invalid session name")
            cmd.extend(["--session", sess])
        if body.get("gpu"):
            gpu = str(body["gpu"]).lower()
            if gpu in ("auto", "g4", "h100", "a100"):
                cmd.extend(["--gpu", gpu])
        if body.get("profile"):
            prof = str(body["profile"]).lower()
            if prof in ("speed", "concur", "agents", "single", "prefill-fast"):
                cmd.extend(["--profile", prof])
        if body.get("ctx"):
            ctx = int(body["ctx"])
            if ctx > 0:
                cmd.extend(["--ctx", str(ctx)])
        if body.get("kv"):
            kv = str(body["kv"]).lower()
            if kv in ("auto", "bf16", "fp8_e4m3", "fp8_e5m2", "int8", "k8v4", "q8_0", "f16"):
                cmd.extend(["--kv", kv])
        if family == "qwen4-nvfp4":
            if body.get("spec") in ("dflash", "nextn", "none"):
                cmd.extend(["--spec", str(body["spec"])])
            if body.get("hicache_gb") is not None:
                hc = str(body["hicache_gb"]).lower()
                if hc == "auto":
                    cmd.append("--hicache")
                elif hc == "0":
                    cmd.append("--no-hicache")
                elif hc.isdigit() and 8 <= int(hc) <= 512:
                    cmd.extend(["--hicache-gb", hc])
        elif family == "qwen4":
            if body.get("quant"):
                cmd.extend(["--quant", str(body["quant"])])
            if body.get("reasoning") in ("auto", "on", "off"):
                cmd.extend(["--reasoning", str(body["reasoning"])])
            if body.get("vision") is False:
                cmd.append("--no-vision")
            elif body.get("vision") is True:
                cmd.append("--vision")
            if body.get("mtp") is False:
                cmd.append("--no-mtp")
            elif body.get("mtp") is True:
                cmd.append("--mtp")
        elif family == "glm53":
            if body.get("variant") in ("stock", "uncensored"):
                cmd.extend(["--variant", str(body["variant"])])
            tier_raw = str(body.get("tier") or "")
            tier_norm = {"2.60": "2.51", "3.10": "3.05", "4.10": "4.05"}.get(tier_raw, tier_raw)
            if tier_norm in ("2.51", "3.05", "4.05"):
                cmd.append(tier_norm)
            if body.get("engine") in ("v3", "stock"):
                cmd.extend(["--engine", str(body["engine"])])
        elif family == "ds41":
            if body.get("drafter") in ("xs2", "full", "none"):
                cmd.extend(["--drafter", str(body["drafter"])])
        if family in ("qwen4", "glm53", "ds41"):
            par = body.get("parallel")
            if par is not None and not isinstance(par, bool) and str(par).strip() != "":
                try:
                    p_int = int(par)
                except (TypeError, ValueError):
                    p_int = 0
                if 1 <= p_int <= 8:
                    cmd.extend(["--parallel", str(p_int)])
        if body.get("bench"):
            cmd.append("--bench")
        if body.get("no_wait"):
            cmd.append("--no-wait")
        return cmd

    def shutdown(self) -> None:
        self._stop_event.set()
        self.allocator.cancel()
        self.usage.flush(force=True)
        if self.tap_state and self.tap_state.state_file:
            try:
                sf = self.tap_state.state_file
                if sf.exists():
                    info = json.loads(sf.read_text(encoding="utf-8"))
                    if info.get("pid") == os.getpid():
                        sf.unlink()
            except Exception:
                pass
        if self.tap_state and self.tap_state.server:
            try:
                self.tap_state.server.shutdown()
            except Exception:
                pass


def make_dashboard_handler(app: DashboardApp):
    class DashboardHandler(http.server.BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt: str, *args: Any) -> None:
            return

        def _send_json(self, data: Any, status: int = 200) -> None:
            raw = json.dumps(data).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True
            self.wfile.write(raw)

        def _read_json(self) -> Dict[str, Any]:
            n = int(self.headers.get("Content-Length", "0") or "0")
            if n <= 0:
                return {}
            raw = self.rfile.read(n)
            data = json.loads(raw.decode("utf-8"))
            if not isinstance(data, dict):
                raise ValueError("JSON body must be an object")
            return data

        def _serve_static(self, req_path: str) -> None:
            clean = urllib.parse.unquote(req_path.split("?", 1)[0]).lstrip("/")
            if not clean:
                clean = "index.html"
            target = (WEB_DIST_DIR / clean).resolve()
            if not str(target).startswith(str(WEB_DIST_DIR.resolve())) or not target.is_file():
                target = WEB_DIST_DIR / "index.html"
            if not target.is_file():
                msg = (
                    b"<h1>colab-serve web bundle not built</h1>"
                    b"<p>Run <code>cd web &amp;&amp; bun install &amp;&amp; bun run build</code>.</p>"
                )
                self.send_response(503)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(msg)))
                self.send_header("Connection", "close")
                self.end_headers()
                self.wfile.write(msg)
                return
            mime, _ = mimetypes.guess_type(str(target))
            raw = target.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", mime or "application/octet-stream")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-cache" if target.name == "index.html" else "public, max-age=3600")
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True
            self.wfile.write(raw)

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Content-Length", "0")
            self.send_header("Connection", "close")
            self.end_headers()

        def do_GET(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path
            qs = urllib.parse.parse_qs(parsed.query)

            if path == "/api/health":
                self._send_json({"ok": True, "web_port": app.web_port, "proxy": app.proxy_info()})
                return
            if path == "/api/overview":
                force = qs.get("refresh", ["0"])[0] in ("1", "true")
                self._send_json(app.overview_payload(force_colab=force))
                return
            if path == "/api/settings":
                raw, err = app.settings.read_raw()
                self._send_json(
                    {
                        "path": display_path(app.settings.path),
                        "exists": app.settings.path.exists(),
                        "error": err,
                        "settings": raw,
                        "global_defaults": GLOBAL_DEFAULTS,
                        "catalog": MODEL_CATALOG,
                    }
                )
                return
            if path == "/api/logs":
                self._send_json({"logs": app.logs.get_logs(), "job": app.logs.get_job()})
                return
            if path == "/api/streams":
                self._send_json(app.tracker.snapshot(tick_sparkline=False))
                return
            if path == "/api/usage":
                self._send_json(app.usage.snapshot())
                return
            if path == "/api/events":
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Connection", "close")
                self.end_headers()
                self.close_connection = True

                q = app.hub.subscribe()
                try:
                    init_snap = app.tracker.snapshot(tick_sparkline=False)
                    self.wfile.write(f"event: streams_tick\ndata: {json.dumps(init_snap, separators=(',', ':'))}\n\n".encode("utf-8"))
                    init_usage = app.usage.snapshot()
                    self.wfile.write(f"event: usage_tick\ndata: {json.dumps(init_usage, separators=(',', ':'))}\n\n".encode("utf-8"))
                    self.wfile.flush()
                    while not app._stop_event.is_set():
                        try:
                            msg = q.get(timeout=15.0)
                            self.wfile.write(msg.encode("utf-8"))
                            self.wfile.flush()
                        except queue.Empty:
                            self.wfile.write(b": keepalive\n\n")
                            self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError, OSError):
                    pass
                finally:
                    app.hub.unsubscribe(q)
                return

            self._serve_static(self.path)

        def do_PUT(self) -> None:
            path = urllib.parse.urlparse(self.path).path
            try:
                body = self._read_json()
                if path == "/api/settings/global":
                    data = app.settings.save_global(body)
                    app.logs.append("Saved global defaults to settings.json", source="settings", level="success")
                    self._send_json({"ok": True, "settings": data})
                    return
                if path == "/api/settings/ui":
                    data = app.settings.save_ui(body)
                    self._send_json({"ok": True, "settings": data})
                    return
                if path.startswith("/api/settings/models/"):
                    family = path.rsplit("/", 1)[-1]
                    data = app.settings.save_model(family, body)
                    app.logs.append(f"Saved {family} preset to settings.json", source="settings", level="success")
                    self._send_json({"ok": True, "settings": data})
                    return
                self._send_json({"error": "Not found"}, status=404)
            except Exception as exc:
                self._send_json({"error": str(exc)}, status=400)

        def do_POST(self) -> None:
            path = urllib.parse.urlparse(self.path).path
            try:
                body = self._read_json()
                if path == "/api/settings/reset":
                    target = str(body.get("target") or "")
                    data = app.settings.reset(target)
                    app.logs.append(f"Reset settings target '{target}'", source="settings", level="info")
                    self._send_json({"ok": True, "settings": data})
                    return
                if path == "/api/actions/allocate":
                    raw, _ = app.settings.read_raw()
                    eff_g = {**GLOBAL_DEFAULTS, **raw.get("global", {})}
                    st = app.allocator.start(
                        gpu_pref=str(body.get("gpu") or "G4"),
                        session=str(body.get("session") or eff_g["session"]),
                        gpu_order=str(body.get("gpu_order") or eff_g["gpu_order"]),
                        wait=bool(body.get("wait", eff_g["wait_for_gpu"])),
                        notify=bool(body.get("notify", eff_g["notify"])),
                    )
                    self._send_json({"ok": True, "allocator": st})
                    return
                if path == "/api/actions/allocate/cancel":
                    cancelled = app.allocator.cancel()
                    self._send_json({"ok": True, "cancelled": cancelled, "allocator": app.allocator.state()})
                    return
                if path == "/api/actions/allocate/dismiss":
                    st = app.allocator.dismiss()
                    self._send_json({"ok": True, "allocator": st})
                    return
                if path == "/api/actions/launch":
                    cmd = app.build_launch_cmd(body)
                    job = app.logs.start_job(
                        name=f"launch:{body.get('model', 'qwen4-nvfp4')}",
                        cmd=cmd,
                        env_extra={"COLAB_SERVE_CONFIG": str(app.settings.path)},
                        on_done=lambda _rc: app.colab.fetch(force=True),
                    )
                    self._send_json({"ok": True, "job": job})
                    return
                if path == "/api/actions/stop":
                    raw, _ = app.settings.read_raw()
                    eff_g = {**GLOBAL_DEFAULTS, **raw.get("global", {})}
                    sess = str(body.get("session") or eff_g["session"])
                    if not re.fullmatch(r"[A-Za-z0-9._-]{1,64}", sess):
                        raise ValueError("Invalid session name")
                    t_port = str(app.api_port)
                    cmd = [str(SCRIPT_DIR / "stop.sh"), sess, t_port]
                    job = app.logs.start_job(
                        name=f"stop:{sess}",
                        cmd=cmd,
                        env_extra={"COLAB_SERVE_CONFIG": str(app.settings.path)},
                        on_done=lambda _rc: app.colab.fetch(force=True),
                    )
                    self._send_json({"ok": True, "job": job})
                    return
                if path == "/api/actions/tunnel":
                    raw, _ = app.settings.read_raw()
                    eff_g = {**GLOBAL_DEFAULTS, **raw.get("global", {})}
                    sess = str(body.get("session") or eff_g["session"])
                    if not re.fullmatch(r"[A-Za-z0-9._-]{1,64}", sess):
                        raise ValueError("Invalid session name")
                    t_port = str(app.api_port)
                    cmd = [str(SCRIPT_DIR / "tunnel.sh"), sess, t_port, "--bg"]
                    job = app.logs.start_job(
                        name=f"tunnel:{sess}",
                        cmd=cmd,
                        env_extra={"COLAB_SERVE_CONFIG": str(app.settings.path)},
                    )
                    self._send_json({"ok": True, "job": job})
                    return
                if path == "/api/actions/cancel":
                    cancelled = app.logs.cancel_job()
                    self._send_json({"ok": True, "cancelled": cancelled})
                    return
                if path == "/api/logs/clear":
                    app.logs.clear_logs()
                    self._send_json({"ok": True})
                    return
                if path == "/api/streams/burst":
                    tel = probe_model_server(app.effective_upstream_port())
                    if not tel["online"]:
                        raise RuntimeError(
                            f"No model server responding on 127.0.0.1:{app.effective_upstream_port()}. Launch or connect a tunnel first."
                        )
                    model_id = str(body.get("model") or tel["model_id"] or "local-model")
                    res = app.burst.start(
                        upstream_port=app.effective_upstream_port(),
                        model_id=model_id,
                        streams=int(body.get("streams", 4)),
                        max_tokens=int(body.get("max_tokens", 256)),
                        custom_prompt=str(body.get("prompt") or ""),
                        shared_prefix=bool(body.get("shared_prefix", True)),
                    )
                    self._send_json({"ok": True, **res})
                    return
                if path == "/api/streams/cancel":
                    self._send_json({"ok": True, "cancelled": app.burst.cancel()})
                    return
                if path == "/api/streams/clear":
                    removed = app.tracker.clear_finished()
                    self._send_json({"ok": True, "removed": removed})
                    return
                if path == "/api/usage/reset":
                    scope = str(body.get("scope") or "session")
                    snap = app.usage.reset(scope)
                    app.hub.publish("usage_tick", snap)
                    app.logs.append(
                        f"Reset {'all-time & session' if scope == 'all' else 'session'} token usage metrics",
                        source="usage",
                        level="info",
                    )
                    self._send_json({"ok": True, "usage": snap})
                    return
                self._send_json({"error": "Not found"}, status=404)
            except Exception as exc:
                self._send_json({"error": str(exc)}, status=400)

    return DashboardHandler


def main() -> int:
    parser = argparse.ArgumentParser(description="colab-serve Web Dashboard & Live Stream Tap Proxy")
    parser.add_argument("--web-port", type=int, default=18101, help="Dashboard UI port (default: 18101)")
    parser.add_argument("--api-port", type=int, default=0, help="Local API port (default: from settings.json or 18100)")
    parser.add_argument("--config", type=str, default=str(DEFAULT_CONFIG_PATH), help="Path to settings.json")
    parser.add_argument("--no-open", action="store_true", help="Do not open browser automatically")
    args = parser.parse_args()

    cfg_path = Path(args.config)
    api_port = args.api_port
    if api_port <= 0:
        store = SettingsStore(cfg_path)
        raw, _ = store.read_raw()
        g = raw.get("global") or {}
        p = g.get("port")
        api_port = int(p) if isinstance(p, int) and 1 <= p <= 65535 else 18100

    app = DashboardApp(config_path=cfg_path, api_port=api_port, web_port=args.web_port)
    app.start_tap_proxy()
    app.start_background_loops()

    server = ReusableThreadingHTTPServer(("127.0.0.1", args.web_port), make_dashboard_handler(app))

    def _sig_handler(_signum: int, _frame: Any) -> None:
        app.shutdown()
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGINT, _sig_handler)
    signal.signal(signal.SIGTERM, _sig_handler)

    url = f"http://127.0.0.1:{args.web_port}"
    pinfo = app.proxy_info()
    print(f"  colab-serve Web Dashboard -> {url}", flush=True)
    if pinfo["mode"] == "primary":
        print(
            f"  Live Stream Tap Proxy     -> http://127.0.0.1:{pinfo['tap_port']}/v1 (forwards to tunnel :{pinfo['upstream_port']})",
            flush=True,
        )
    elif pinfo["mode"] == "secondary":
        print(
            f"  Attached Live Tunnel      -> http://127.0.0.1:{pinfo['upstream_port']}/v1 (optional tap proxy on :{pinfo['tap_port']})",
            flush=True,
        )
    print("  Press Ctrl+C to stop dashboard (running Colab VMs stay online).\n", flush=True)

    if not args.no_open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    finally:
        app.shutdown()
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
