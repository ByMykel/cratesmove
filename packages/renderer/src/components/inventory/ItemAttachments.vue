<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { TriangleAlert } from 'lucide-vue-next';
import type { Attachment } from '@/types/steam';
import { useAttachmentName } from '@/composables/useAttachmentName';
import { useMarketLinks } from '@/composables/useMarketLinks';
import { usePrices } from '@/composables/usePrices';
import { thumb } from '@/utils/thumb';

const props = defineProps<{ attachments?: readonly Attachment[] }>();

const { t } = useI18n();
const { attachmentName } = useAttachmentName();
const { marketLinks } = useMarketLinks();
const { getPrice, formatPrice } = usePrices();

const names = computed(() => props.attachments?.map(attachmentName).join('\n'));
</script>

<template>
  <UPopover v-if="attachments?.length">
    <button
      type="button"
      class="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded px-1 hover:bg-(--ui-bg-accented)"
      :title="names"
      :aria-label="names"
      @click.stop
      @keydown.stop
    >
      <template v-for="(attachment, index) in attachments" :key="index">
        <img
          v-if="attachment.name"
          :src="thumb(attachment.image)"
          alt=""
          class="h-5 w-auto object-contain"
          loading="lazy"
        />
        <TriangleAlert v-else class="h-3.5 w-3.5 text-amber-500" />
      </template>
    </button>
    <template #content>
      <ul class="max-w-md p-2 text-sm">
        <li
          v-for="(attachment, index) in attachments"
          :key="index"
          class="flex items-center gap-3 p-1"
        >
          <img
            v-if="attachment.name"
            :src="thumb(attachment.image, '128fx128f')"
            alt=""
            class="h-12 w-16 shrink-0 object-contain"
          />
          <span v-else class="flex h-12 w-16 shrink-0 items-center justify-center">
            <TriangleAlert class="h-5 w-5 text-amber-500" />
          </span>
          <div class="min-w-0">
            <p class="select-text">{{ attachmentName(attachment) }}</p>
            <p v-if="!attachment.name" class="text-xs text-(--ui-text-muted)">
              {{ t('table.unknownAttachmentHint') }}
            </p>
            <div v-else-if="attachment.marketable" class="flex items-center gap-0.5">
              <span
                v-if="getPrice(attachment.name) != null"
                class="me-1 text-xs tabular-nums text-(--ui-text-muted)"
              >
                {{ formatPrice(getPrice(attachment.name)) }}
              </span>
              <a
                v-for="link in marketLinks(attachment.name)"
                :key="link.source"
                :href="link.url"
                target="_blank"
                :title="link.label"
                :aria-label="link.label"
                class="rounded p-1 hover:bg-(--ui-bg-accented)"
              >
                <img :src="link.icon" alt="" class="size-4 rounded-sm" />
              </a>
            </div>
          </div>
        </li>
      </ul>
    </template>
  </UPopover>
</template>
