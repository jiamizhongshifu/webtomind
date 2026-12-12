import 'react';

declare module 'react' {
  // GlassStyles uses React 19's stylesheet attributes. React 18 emits them inline.
  interface StyleHTMLAttributes<T> {
    href?: string;
    precedence?: string;
  }
}
