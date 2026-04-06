import { EditorLoadingShell } from "@/components/editor/editor-loading-shell";

export default function TemplateEditorLoading() {
  return (
    <EditorLoadingShell
      eyebrow="Opening editor"
      title="Loading your latest working state"
      description="We are preparing the editor, checking the latest draft, loading version history, and warming up the preview so you do not land on a blank screen."
      detail="If a recent local recovery copy exists, it will be preferred before the original template."
    />
  );
}
