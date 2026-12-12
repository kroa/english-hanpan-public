import './Shapes.css';

/**
 * Scandi shape collage (docs/design/scandi-elementary.md 2절): circle, arch and half circle sit behind the screen.
 * Pure decoration: aria-hidden, no pointer events, transform/opacity animation only.
 * How many show and how big comes from [data-grade] in Shapes.css (1~2학년 4, 3~4학년 3, 5~6학년 2).
 */
export function Shapes() {
  return (
    <div className="shapes" aria-hidden="true" data-testid="shapes">
      <span className="shape shape--circle" />
      <span className="shape shape--arch" />
      <span className="shape shape--half" />
      <span className="shape shape--dot" />
    </div>
  );
}
