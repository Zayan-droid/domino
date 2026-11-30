import { UiIcon } from './art.jsx';

/** A small illustrated heading gives each destination its own identity. */
export default function ScreenIntro({ icon, eyebrow, title, children }) {
  return (
    <section className="screenintro">
      <UiIcon name={icon} className="screenintro__art" />
      <div>
        <span className="screenintro__eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
    </section>
  );
}
