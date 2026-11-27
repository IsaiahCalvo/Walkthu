export type Metadata = {
  metadataBase?: URL | null;
  title?: string | { default?: string; template?: string };
  description?: string;
  applicationName?: string;
  creator?: string;
  publisher?: string;
  robots?: string | { index?: boolean; follow?: boolean };
  openGraph?: {
    title?: string;
    description?: string;
    url?: string;
    siteName?: string;
    type?: string;
    images?: unknown;
  };
  twitter?: {
    card?: string;
    title?: string;
    description?: string;
    images?: unknown;
  };
  [key: string]: unknown;
};

export type Viewport = {
  width?: string | number;
  initialScale?: number;
  maximumScale?: number;
  userScalable?: boolean;
  viewportFit?: string;
  themeColor?: string;
};

// eslint-disable-next-line @typescript-eslint/no-namespace -- mirrors Next's MetadataRoute type namespace for the Vite runtime shim.
export namespace MetadataRoute {
  export type Manifest = {
    name?: string;
    short_name?: string;
    description?: string;
    start_url?: string;
    display?: string;
    background_color?: string;
    theme_color?: string;
    icons?: Array<{
      src: string;
      sizes?: string;
      type?: string;
      purpose?: string;
    }>;
  };
}
