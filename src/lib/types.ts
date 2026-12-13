// Core types for Sci-QH entries, packages, and taxonomy

export type ScienceId = string;
export type SubcategoryId = string;

export interface Subcategory {
  id: SubcategoryId;
  name: string;
  description?: string;
}

export interface Science {
  id: ScienceId;
  name: string;
  icon?: string;
  subcategories: Subcategory[];
}

export interface Taxonomy {
  version: number;
  sciences: Science[];
}

export interface VerseRef {
  surah: number;
  ayah: number;
  text?: string;
  translation?: string;
}

export interface HadithRef {
  collection: string;
  book?: string;
  number?: string;
  text?: string;
}

export interface Entry {
  id: string;
  title: string;
  scienceId: ScienceId;
  subcategoryId?: SubcategoryId;
  summary: string;
  body?: string;
  verses?: VerseRef[];
  hadiths?: HadithRef[];
  tags?: string[];
  sources?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface PackageMeta {
  id: string;
  name: string;
  version: string;
  author?: string;
  description?: string;
  createdAt: string;
  entryCount: number;
}

export interface SignedPackage {
  meta: PackageMeta;
  entries: Entry[];
  taxonomy?: Taxonomy;
  signature?: string;
}
