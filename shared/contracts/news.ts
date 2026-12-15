// Tin tức do bot thu thập (GET news).
export interface NewsItem { m: string; title: string; url: string; domain: string | null; lang: string | null; at: string | null; tags: string[]; src: string }
export interface NewsList { hours: number; items: NewsItem[]; updatedAt: string | null }
