"use client";

import { useState } from "react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Eye, EyeOff } from "lucide-react";

interface ApiKeyInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  autoComplete?: string;
}

/**
 * Masked API key input with a visibility toggle. The value is masked
 * as a password field until revealed. No fake credentials are used.
 */
export function ApiKeyInput({
  id,
  value,
  onChange,
  disabled = false,
  autoComplete = "off",
}: ApiKeyInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <InputGroup className="h-[41px] rounded-lg bg-card">
      <InputGroupInput
        className="px-3 text-sm"
        id={id}
        type={visible ? "text" : "password"}
        placeholder="••••••••••••"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        autoComplete={autoComplete}
        aria-label="Ключ API"
      />
      <InputGroupAddon align="inline-end">
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? "Приховати ключ" : "Показати ключ"}
          aria-pressed={visible}
          className="text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
          disabled={disabled}
          tabIndex={disabled ? -1 : 0}
        >
          {visible ? <EyeOff className="size-[17px]" /> : <Eye className="size-[17px]" />}
        </button>
      </InputGroupAddon>
    </InputGroup>
  );
}
