import type { ModelFamily } from "@/types";

/**
 * Schema-driven preset definitions. Mirrors the per-model knobs accepted by
 * start.sh / dashboard/server.py::build_launch_cmd so the UI can render
 * forms, highlight overrides vs built-in defaults and preview the equivalent CLI.
 */
export type PresetOption = { value: string; label: string; note?: string };

export type PresetField =
  | {
      key: string;
      label: string;
      hint?: string;
      kind: "select";
      numeric?: boolean;
      options: PresetOption[];
    }
  | {
      key: string;
      label: string;
      hint?: string;
      kind: "switch";
    };

export interface PresetGroup {
  title: string;
  fields: PresetField[];
}

const GPU_OPTS: PresetOption[] = [
  { value: "G4", label: "G4", note: "96 GB · 12.35 CU/h" },
  { value: "H100", label: "H100", note: "80 GB · 18.05 CU/h" },
  { value: "auto", label: "Auto", note: "G4 → H100" },
];

export const PRESET_SCHEMA: Record<ModelFamily, PresetGroup[]> = {
  "qwen4-nvfp4": [
    {
      title: "Runtime",
      fields: [
        {
          key: "profile",
          label: "Profile",
          hint: "speed = Marlin W4A16 for 1–8 agents · concur = CUTLASS W4A4 for 8–32 agents",
          kind: "select",
          options: [
            { value: "speed", label: "speed", note: "Marlin · 1–8 agents" },
            { value: "concur", label: "concur", note: "CUTLASS · 8–32 agents" },
          ],
        },
        {
          key: "spec",
          label: "Speculative decoding",
          hint: "DFlash2 block-8 gives the highest solo and multi-agent speed",
          kind: "select",
          options: [
            { value: "dflash", label: "dflash", note: "DFlash2 block-8" },
            { value: "nextn", label: "nextn", note: "native MTP" },
            { value: "none", label: "none", note: "disabled" },
          ],
        },
        {
          key: "moe_backend",
          label: "MoE runner backend",
          hint: "auto picks Marlin for speed and flashinfer_cutlass for concur",
          kind: "select",
          options: [
            { value: "auto", label: "auto" },
            { value: "marlin", label: "marlin" },
            { value: "flashinfer_cutlass", label: "flashinfer_cutlass" },
          ],
        },
      ],
    },
    {
      title: "Memory",
      fields: [
        {
          key: "ctx",
          label: "Context length",
          kind: "select",
          numeric: true,
          options: [
            { value: "131072", label: "131K" },
            { value: "262144", label: "262K" },
            { value: "524288", label: "524K" },
            { value: "1048576", label: "1M" },
          ],
        },
        {
          key: "kv",
          label: "KV cache dtype",
          hint: "bf16 is lossless (~1.05M token GPU KV pool)",
          kind: "select",
          options: [
            { value: "bf16", label: "bf16", note: "lossless" },
            { value: "fp8_e4m3", label: "fp8_e4m3" },
            { value: "fp8_e5m2", label: "fp8_e5m2" },
          ],
        },
        {
          key: "hicache_gb",
          label: "Host RAM L2 HiCache",
          hint: "Opt-in host RAM KV cache, up to 120 GiB on G4",
          kind: "select",
          options: [
            { value: "0", label: "Off" },
            { value: "auto", label: "Auto", note: "≤120 GiB" },
            { value: "64", label: "64 GiB" },
            { value: "96", label: "96 GiB" },
            { value: "120", label: "120 GiB" },
          ],
        },
      ],
    },
  ],
  qwen4: [
    {
      title: "Weights",
      fields: [
        {
          key: "quant",
          label: "Quantization",
          hint: "Q8_0 (60 GB) fits fully in G4 96 GB and H100 80 GB",
          kind: "select",
          options: [
            { value: "q8_0", label: "Q8_0", note: "60.0 GB · 91.6%" },
            { value: "q6_k", label: "AD-Q6_K", note: "54.1 GB · 91.5%" },
            { value: "q5_k_m", label: "AD-Q5_K_M", note: "43.7 GB · 91.3%" },
            { value: "q4_k_m", label: "AD-Q4_K_M", note: "38.6 GB · 90.5%" },
            { value: "iq4_xs", label: "AD-IQ4_XS", note: "35.4 GB" },
            { value: "iq3_s", label: "AD-IQ3_S", note: "31.1 GB" },
            { value: "iq2_xs", label: "AD-IQ2_XS", note: "24.2 GB" },
            { value: "iq2_xxs", label: "AD-IQ2_XXS", note: "23.1 GB" },
          ],
        },
        {
          key: "gpu",
          label: "GPU target",
          hint: "auto rotates through your fallback GPU order",
          kind: "select",
          options: [...GPU_OPTS, { value: "A100", label: "A100" }],
        },
      ],
    },
    {
      title: "Runtime",
      fields: [
        {
          key: "profile",
          label: "Profile",
          hint: "speed = 4 unified slots · concur = 8 unified slots",
          kind: "select",
          options: [
            { value: "speed", label: "speed", note: "4 slots" },
            { value: "concur", label: "concur", note: "8 slots" },
          ],
        },
        {
          key: "reasoning",
          label: "Reasoning mode",
          kind: "select",
          options: [
            { value: "auto", label: "auto" },
            { value: "on", label: "on" },
            { value: "off", label: "off" },
          ],
        },
        { key: "mtp", label: "Built-in MTP speculative decoding", kind: "switch" },
        {
          key: "vision",
          label: "Vision projector (mmproj BF16)",
          hint: "+0.9 GB for screenshot & image understanding",
          kind: "switch",
        },
      ],
    },
    {
      title: "Memory",
      fields: [
        {
          key: "ctx",
          label: "Context length",
          kind: "select",
          numeric: true,
          options: [
            { value: "65536", label: "64K" },
            { value: "131072", label: "131K" },
            { value: "262144", label: "262K" },
            { value: "524288", label: "524K" },
          ],
        },
        {
          key: "kv",
          label: "KV cache dtype",
          kind: "select",
          options: [
            { value: "q8_0", label: "q8_0" },
            { value: "bf16", label: "bf16" },
            { value: "f16", label: "f16" },
          ],
        },
      ],
    },
  ],
  glm53: [
    {
      title: "Weights",
      fields: [
        {
          key: "variant",
          label: "Weight variant",
          hint: "Self-calibrated stock retains max reasoning; uncensored uses MikeRoz abliterated EXL3",
          kind: "select",
          options: [
            { value: "stock", label: "Self-calibrated", note: "turboderp · max reasoning" },
            { value: "uncensored", label: "Uncensored", note: "MikeRoz · abliterated" },
          ],
        },
        {
          key: "tier",
          label: "EXL3 quantization tier",
          kind: "select",
          options: [
            { value: "2.51", label: "2.60 / 2.51 bpw", note: "~100 GiB · fastest" },
            { value: "3.05", label: "3.10 / 3.05 bpw", note: "~119 GiB · smart default" },
            { value: "4.05", label: "4.10 / 4.05 bpw", note: "~155 GiB · Q4-class" },
          ],
        },
        { key: "gpu", label: "GPU target", kind: "select", options: GPU_OPTS },
      ],
    },
    {
      title: "Runtime",
      fields: [
        {
          key: "profile",
          label: "Profile",
          kind: "select",
          options: [
            { value: "agents", label: "agents", note: "2–4 agents · 4 slots" },
            { value: "single", label: "single", note: "solo · 1 slot" },
            { value: "concur", label: "concur", note: "8 agents · 8 slots" },
            { value: "prefill-fast", label: "prefill-fast", note: "solo · v3 only" },
          ],
        },
        {
          key: "parallel",
          label: "Concurrency slots",
          hint: "auto uses profile default (agents=4, single=1, concur=8); override for 2–4 agents",
          kind: "select",
          options: [
            { value: "", label: "auto", note: "profile default" },
            { value: "1", label: "1", note: "solo" },
            { value: "2", label: "2", note: "2 agents" },
            { value: "3", label: "3", note: "3 agents" },
            { value: "4", label: "4", note: "4 agents" },
            { value: "6", label: "6", note: "6 agents" },
            { value: "8", label: "8", note: "8 agents" },
          ],
        },
        {
          key: "engine",
          label: "Engine",
          kind: "select",
          options: [
            { value: "v3", label: "v3", note: "Maxrio9" },
            { value: "stock", label: "stock", note: "upstream Maya" },
          ],
        },
      ],
    },
    {
      title: "Memory",
      fields: [
        {
          key: "ctx",
          label: "Context length",
          kind: "select",
          numeric: true,
          options: [
            { value: "131072", label: "131K" },
            { value: "262144", label: "262K" },
          ],
        },
        {
          key: "kv",
          label: "KV cache",
          hint: "auto picks 64K VRAM-resident int8 streaming for 4-slot agents",
          kind: "select",
          options: [
            { value: "auto", label: "auto" },
            { value: "int8", label: "int8" },
            { value: "k8v4", label: "k8v4" },
          ],
        },
      ],
    },
  ],
  ds41: [
    {
      title: "Runtime",
      fields: [
        {
          key: "drafter",
          label: "DSpark drafter",
          kind: "select",
          options: [
            { value: "xs2", label: "xs2", note: "4.25 GB · fast" },
            { value: "full", label: "full", note: "7.97 GB" },
            { value: "none", label: "none", note: "disabled" },
          ],
        },
        {
          key: "profile",
          label: "Profile",
          kind: "select",
          options: [
            { value: "single", label: "single", note: "1 slot" },
            { value: "concur", label: "concur", note: "4 slots · SLOT_KEEP=1" },
          ],
        },
        { key: "gpu", label: "GPU target", kind: "select", options: GPU_OPTS },
      ],
    },
    {
      title: "Memory",
      fields: [
        {
          key: "ctx",
          label: "Context length",
          kind: "select",
          numeric: true,
          options: [
            { value: "131072", label: "131K" },
            { value: "262144", label: "262K" },
          ],
        },
      ],
    },
  ],
};

export function allFields(family: ModelFamily): PresetField[] {
  return PRESET_SCHEMA[family].flatMap((g) => g.fields);
}

export function fieldValueToString(v: unknown): string {
  if (v === undefined || v === null) return "";
  return String(v);
}

export function isFieldModified(
  draft: Record<string, unknown>,
  defaults: Record<string, unknown>,
  key: string
): boolean {
  const d = defaults[key];
  const v = draft[key];
  if (typeof d === "boolean" || typeof v === "boolean") {
    return (v !== false) !== (d !== false);
  }
  return fieldValueToString(v) !== fieldValueToString(d);
}

/** Client-side mirror of server.py build_launch_cmd for a human-readable preview. */
export function buildCliPreview(
  family: ModelFamily,
  draft: Record<string, unknown>,
  defaults: Record<string, unknown>
): string {
  const parts: string[] = ["./start.sh", family];
  const changed = (k: string) => isFieldModified(draft, defaults, k);
  const val = (k: string) => fieldValueToString(draft[k]);

  if (family === "glm53" && changed("variant")) parts.push("--variant", val("variant"));
  if (family === "glm53" && changed("tier")) parts.push(val("tier"));
  if (changed("gpu")) parts.push("--gpu", val("gpu").toLowerCase());
  if (changed("profile")) parts.push("--profile", val("profile"));
  if (changed("ctx")) parts.push("--ctx", val("ctx"));
  if (changed("kv")) parts.push("--kv", val("kv"));

  if (family === "qwen4-nvfp4") {
    if (changed("spec")) parts.push("--spec", val("spec"));
    if (changed("hicache_gb")) {
      const hc = val("hicache_gb");
      if (hc === "auto") parts.push("--hicache");
      else if (hc === "0") parts.push("--no-hicache");
      else parts.push("--hicache-gb", hc);
    }
    if (changed("moe_backend")) parts.push("--moe-backend", val("moe_backend"));
  } else if (family === "qwen4") {
    if (changed("quant")) parts.push("--quant", val("quant"));
    if (changed("reasoning")) parts.push("--reasoning", val("reasoning"));
    if (changed("vision")) parts.push(draft.vision === false ? "--no-vision" : "--vision");
    if (changed("mtp")) parts.push(draft.mtp === false ? "--no-mtp" : "--mtp");
  } else if (family === "glm53") {
    if (changed("engine")) parts.push("--engine", val("engine"));
  } else if (family === "ds41") {
    if (changed("drafter")) parts.push("--drafter", val("drafter"));
  }
  if (
    (family === "qwen4" || family === "glm53" || family === "ds41") &&
    changed("parallel") &&
    val("parallel") !== ""
  ) {
    parts.push("--parallel", val("parallel"));
  }
  return parts.join(" ");
}
