// The project brief placeholders. Only these keys are substituted in
// PROJECT.md; every other template file is copied byte for byte.

export const TEMPLATE_FIELDS = ['title', 'language', 'audience', 'subject'] as const;

export type TemplateField = (typeof TEMPLATE_FIELDS)[number];
export type TemplateFields = Record<TemplateField, string>;

export function isTemplateField(value: string): value is TemplateField {
  return TEMPLATE_FIELDS.some((field) => field === value);
}

export function substituteTemplateFields(content: string, fields: TemplateFields): string {
  return content.replace(
    /\{\{(title|language|audience|subject)\}\}/g,
    (match, key: string) => (isTemplateField(key) ? fields[key] : match),
  );
}
