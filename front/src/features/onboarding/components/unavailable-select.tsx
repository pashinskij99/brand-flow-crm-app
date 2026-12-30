"use client";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { ChevronDown } from "lucide-react";

interface UnavailableSelectProps {
  id: string;
  label: string;
  placeholder: string;
  /** Availability message shown under the control. */
  message: string;
}

/**
 * Placeholder for a searchable select (sender, city/warehouse) whose
 * data source is not implemented yet. Rendered disabled with a clear
 * availability message; no fake options are shown.
 */
export function UnavailableSelect({
  id,
  label,
  placeholder,
  message,
}: UnavailableSelectProps) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[13px] font-medium text-foreground">
        {label}
      </label>
      <InputGroup className="h-[41px] rounded-lg bg-card">
        <InputGroupInput
          className="px-3 text-sm"
          id={id}
          placeholder={placeholder}
          disabled
          aria-disabled="true"
          readOnly
        />
        <InputGroupAddon align="inline-end">
          <ChevronDown
            className="size-[17px] text-muted-foreground"
            aria-hidden="true"
          />
        </InputGroupAddon>
      </InputGroup>
      <p className="text-xs text-muted-foreground">{message}</p>
    </div>
  );
}
