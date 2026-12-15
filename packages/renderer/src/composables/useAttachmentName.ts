import { useI18n } from 'vue-i18n';
import type { Attachment } from '@/types/steam';

export function useAttachmentName() {
  const { t } = useI18n();

  function attachmentName({ display_name, type, id }: Attachment): string {
    return display_name ?? t(`table.unknownAttachment.${type}`, { id });
  }

  return { attachmentName };
}
