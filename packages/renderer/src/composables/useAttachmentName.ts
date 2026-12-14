import { useI18n } from 'vue-i18n';
import type { Attachment } from '@/types/steam';
import { useItemNames } from '@/composables/useItemNames';

export function useAttachmentName() {
  const { t } = useI18n();
  const { displayName } = useItemNames();

  function attachmentName({ name, type, id }: Attachment): string {
    return name ? displayName(name) : t(`table.unknownAttachment.${type}`, { id });
  }

  return { attachmentName };
}
