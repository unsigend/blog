/// <reference path="../.astro/types.d.ts" />
/// <reference types="astro/client" />

interface Window {
	// Defined by the inline theme script in BaseHead.astro
	applyTheme: () => void
}
