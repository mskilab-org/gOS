import React from "react";
import { Button, Tooltip } from "antd";
import { BsFileText } from "react-icons/bs";

export default function VariantNotesIndicator({ record, onOpen, label }) {
  if (typeof record.notes !== "string" || !record.notes.trim()) return null;

  return (
    <Tooltip
      title={<><strong>{label}</strong><div style={{ whiteSpace: "pre-wrap" }}>{record.notes}</div></>}
    >
      <Button
        type="text"
        size="small"
        className="filtered-events-notes-indicator"
        aria-label={label}
        icon={<BsFileText aria-hidden="true" />}
        onClick={() => onOpen(record, "detail")}
      />
    </Tooltip>
  );
}
