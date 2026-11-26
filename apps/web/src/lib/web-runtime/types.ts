export type Metadata = {
  title?: string | { default?: string; template?: string };
  description?: string;
  robots?: string | { index?: boolean; follow?: boolean };
};

export type Viewport = {
  width?: string | number;
  initialScale?: number;
  maximumScale?: number;
  userScalable?: boolean;
  viewportFit?: string;
  themeColor?: string;
};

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
