export const normalizeCaseText = (value) => {
  if (value == null) return null;
  const text = `${value}`.trim();
  return text.length > 0 ? text : null;
};

export const formatCaseTagline = (tumorType, disease) => {
  const tumorTypeText = normalizeCaseText(tumorType);
  const diseaseText = normalizeCaseText(disease);
  const parts = [
    tumorTypeText,
    diseaseText &&
    diseaseText.toLowerCase() !== tumorTypeText?.toLowerCase()
      ? diseaseText
      : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" — ") : null;
};
