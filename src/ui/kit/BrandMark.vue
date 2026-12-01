<script setup>
import { BRAND_MARK_PATH, BRAND_MARK_VIEWBOX } from '../brandMark.js';

// The peak, inline and decorative: it fills with `currentColor`, so the
// caller's colour (the accent, a dim tint) decides how loud it is.
</script>

<template>
  <svg
    class="brand-mark"
    :viewBox="BRAND_MARK_VIEWBOX"
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
  >
    <path :d="BRAND_MARK_PATH" />
  </svg>
</template>
