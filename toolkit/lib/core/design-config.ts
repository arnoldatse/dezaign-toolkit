// The shape of design.json (the registry of a design), as the toolkit reads it. Types only: nothing here exists at run time,
// and nothing here checks a file (npm run check does).

export type Platform = 'web' | 'mobile' | 'desktop';

/** A part of the design that inherits from the ones above it (lib/core/spaces.ts). */
export interface Space {
  /** kebab-case names separated by / (client/web); '' is the shared space, which design.json does not list */
  id: string;
  title: string;
  platform?: Platform;
  /** its empty folders of pages and of components */
  folders?: Folders;
}

/** A page or a component of the design. */
export interface DesignEntry {
  /** kebab-case, the name of its folder */
  id: string;
  /** pages have one, components do not */
  title?: string;
  status: 'draft' | 'review' | 'validated';
  /** YYYY-MM-DD, required when validated */
  validatedOn?: string | null;
  /** its space; absent: the shared one */
  space?: string;
  /** the folder it is listed in (mobile/onboarding); its files stay in pages/<id>/ or components/<id>/ */
  folder?: string;
}

/** The empty folders of the pages and of the components, kept until deleted. */
export interface Folders {
  pages?: string[];
  components?: string[];
}

/** A theme made in the toolkit (tokens/themes/<id>.css). */
export interface Theme {
  id: string;
  title: string;
}

/** Where `dezaign deliver` sends a part of the design; a key left out comes from the level above. */
export interface DeliveryTarget {
  /** a git URL or a local path */
  repository?: string;
  base?: string;
  /** where the toolkit sits in that repository */
  folder?: string;
  /** 'package' when the toolkit is installed there with npm */
  layout?: string;
  host?: string;
}

/** An entry of "parts": where one part goes. */
export interface DeliveryPart extends DeliveryTarget {
  /** the folder of this part */
  path?: string;
}

/** design.json "delivery"; the keys of `paths` and `parts` are part names (ui, wireframes, documents…). */
export interface Delivery extends DeliveryTarget {
  paths?: Record<string, string>;
  parts?: Record<string, DeliveryPart>;
}

/** design.json as a valid design has it. */
export interface DesignConfig {
  name: string;
  /** the design owner, written in the history of the review comments */
  owner?: string;
  platform?: Platform;
  /** how the application's front end is built, and where its rules are */
  target?: { frontend?: string; rules?: string };
  /** a part set to false leaves every screen; absent: used */
  features?: { ui?: boolean; wireframes?: boolean; architecture?: boolean; documents?: boolean };
  languages: string[];
  defaultLanguage: string;
  /** sizes in pixels, by name (mobile, tablet, desktop) */
  viewports: Record<string, { width: number; height: number }>;
  /** widths in pixels, by name */
  breakpoints?: Record<string, number>;
  themes?: Theme[];
  /** the id of the theme of the application; absent or 'base': the base tokens */
  theme?: string;
  delivery?: Delivery;
  pages: DesignEntry[];
  components: DesignEntry[];
  spaces?: Space[];
  /** the empty folders of the shared space */
  folders?: Folders;
}

/** design.json before it is checked: any of its top-level parts may be missing, and what they hold is not checked either. */
export type RawDesign = Partial<DesignConfig>;
