import { vi } from 'vitest';

// Mock fetch globally
(globalThis as any).fetch = vi.fn();

// Mock IntersectionObserver
(globalThis as any).IntersectionObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Mock matchMedia
(globalThis as any).matchMedia = vi.fn(() => ({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  media: '',
  onchange: null,
  addListener: vi.fn(),
  removeListener: vi.fn(),
  dispatchEvent: vi.fn(() => true),
}));
