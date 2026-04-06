export const en = {
  app: {
    language: "en",
    metadata: {
      title: "Scriban - Template Editing Studio",
      description:
        "A professional visual editor for email and document templates.",
    },
    navigation: {
      dashboard: "Dashboard",
      import: "Import",
      export: "Export",
      settings: "Settings",
      studioTitle: "Template Studio",
      studioTagline: "A local-first template editor for internal teams",
      internalOnly: "Internal use",
      openImport: "Open import",
      categories: "Categories",
      categoriesHint: "Breakdown by workspace source files",
      localSource: "Local source",
    },
  },
} as const;

export type AppDictionary = typeof en;
