import { useRef, useState } from "react";
import { Navigate } from "react-router";
import { Trash2, Upload } from "lucide-react";
import { Badge, Button, Card, useToast } from "../components/ui/index.js";
import { useAuth } from "../features/auth/authContext.js";
import BrandColorPicker from "../features/onboarding/BrandColorPicker.jsx";
import { useRemoveLogo, useUploadLogo } from "../features/workspaces/useLogo.js";
import { useUpdateWorkspace } from "../features/workspaces/useUpdateWorkspace.js";
import { brandStyle, isUsableBrandColor } from "../lib/brand.js";
import { HEX_PATTERN } from "../lib/color.js";

const DEFAULT_COLOR = "#2b4bd3";
const MAX_LOGO_BYTES = 1024 * 1024;
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

const colorProblem = (color) => {
  if (!HEX_PATTERN.test(color)) {
    return "Use a colour like #2b4bd3";
  }
  if (!isUsableBrandColor(color)) {
    return "This colour is too light for white text to be readable on it. Pick a darker one.";
  }

  return "";
};

const BrandingPage = () => {
  const { activeWorkspace } = useAuth();
  const toast = useToast();
  const update = useUpdateWorkspace();
  const upload = useUploadLogo();
  const remove = useRemoveLogo();
  const fileInput = useRef(null);
  const saved = (activeWorkspace?.brandColor ?? DEFAULT_COLOR).toLowerCase();
  const [color, setColor] = useState(saved);
  const [logoError, setLogoError] = useState("");

  if (!activeWorkspace) {
    return null;
  }
  if (activeWorkspace.role !== "owner" && activeWorkspace.role !== "admin") {
    return <Navigate to="/" replace />;
  }

  const workspaceId = activeWorkspace.id;
  const problem = colorProblem(color);
  const dirty = color.toLowerCase() !== saved;

  const saveColor = () => {
    update.mutate(
      { workspaceId, changes: { brandColor: color.toLowerCase() } },
      {
        onSuccess: () => {
          toast.show("Brand colour saved.");
        },
        onError: (error) => {
          toast.show(error.message);
        },
      },
    );
  };

  const handleFile = (event) => {
    const file = event.target.files?.[0];

    // Clearing the input lets the same file be chosen again later.
    event.target.value = "";

    if (!file) {
      return;
    }
    if (!LOGO_TYPES.includes(file.type)) {
      setLogoError("Use a PNG, JPEG or WebP image.");

      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setLogoError("A logo can be at most 1 MB.");

      return;
    }

    setLogoError("");
    upload.mutate(
      { workspaceId, file },
      {
        onSuccess: () => {
          toast.show("Logo updated.");
        },
        onError: (error) => {
          setLogoError(error.message);
        },
      },
    );
  };

  const removeLogo = () => {
    setLogoError("");
    remove.mutate(
      { workspaceId },
      {
        onSuccess: () => {
          toast.show("Logo removed.");
        },
        onError: (error) => {
          setLogoError(error.message);
        },
      },
    );
  };

  const logo = activeWorkspace.logoUrl;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <Card title="Logo">
        <p className="text-sm text-ink-soft">
          Clients see your logo at the top of their portal. Use a PNG, JPEG or WebP image, up to 1
          MB. Without one, they see your workspace name.
        </p>

        <div className="mt-4 flex min-h-20 items-center rounded-control bg-sunken/60 p-4">
          {logo ? (
            <img
              src={logo}
              alt={`${activeWorkspace.name} logo`}
              className="h-12 w-auto max-w-60 object-contain"
            />
          ) : (
            <p className="text-sm text-ink-muted">No logo yet.</p>
          )}
        </div>

        {logoError && (
          <p role="alert" className="mt-3 text-sm text-clay-600">
            {logoError}
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-3">
          <input
            ref={fileInput}
            type="file"
            accept={LOGO_TYPES.join(",")}
            onChange={handleFile}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
          />
          <Button
            icon={Upload}
            loading={upload.isPending}
            onClick={() => {
              fileInput.current?.click();
            }}
          >
            {logo ? "Replace logo" : "Upload logo"}
          </Button>
          {logo && (
            <Button
              variant="secondary"
              icon={Trash2}
              loading={remove.isPending}
              onClick={removeLogo}
            >
              Remove
            </Button>
          )}
        </div>
      </Card>

      <Card title="Brand colour">
        <p className="mb-4 text-sm text-ink-soft">
          Buttons and highlights on your clients' pages use this colour. Your own team keeps Orbit's
          blue.
        </p>
        <BrandColorPicker value={color} onChange={setColor} error={problem} />
        <Button
          className="mt-5"
          loading={update.isPending}
          disabled={!dirty || Boolean(problem)}
          onClick={saveColor}
        >
          Save colour
        </Button>
      </Card>

      <Card title="What clients see">
        <div
          aria-hidden="true"
          style={brandStyle(color)}
          className="rounded-control bg-canvas p-5 ring-1 ring-line"
        >
          <div className="mb-4 flex h-9 items-center">
            {logo ? (
              <img src={logo} alt="" className="h-9 w-auto max-w-44 object-contain" />
            ) : (
              <span className="truncate font-display text-3xl leading-none text-ink">
                {activeWorkspace.name}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-surface p-4 ring-1 ring-line">
            <div>
              <p className="text-sm font-medium text-ink">INV-0001</p>
              <p className="text-xs text-ink-soft">Due in 14 days</p>
            </div>
            <Badge tone="brand">Sent</Badge>
            <Button tabIndex={-1}>Pay now</Button>
          </div>
        </div>
        <p className="mt-3 text-xs text-ink-muted">
          The preview shows the colour you've picked, even before you save it.
        </p>
      </Card>
    </div>
  );
};

export default BrandingPage;
