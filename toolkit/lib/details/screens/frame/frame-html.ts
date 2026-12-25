// The markup of the frame's bar: the devices, the breakpoints, the size with its steppers and the zoom.
// The `!`: each axis has its two arrow names.
import { DEVICES } from '../../../core/frame-size.js';
import type { Axis, Breakpoint } from '../../../core/frame-size.js';
import { tt } from '../../dom/toolkit-i18n.js';
import { button, esc, icon, segmented } from '../../dom/ui.js';

// A size field with its two arrows (more, less) at the right
function stepperHtml(axis: Axis, label: string) {
  const arrow = (direction: number, name: string) => `<button type="button" class="tk-frame__step" data-step="${axis}:${direction}" tabindex="-1" aria-label="${esc(tt(`frame.${name}`))}" title="${esc(tt(`frame.${name}`))}">${icon(direction > 0 ? 'chevron-up' : 'chevron-down', 'sm')}</button>`;
  const names = axis === 'w' ? ['wider', 'narrower'] : ['taller', 'shorter'];
  return `<span class="tk-frame__stepper">
      <input class="tk-input tk-input--sm tk-frame__number tk-mono" data-${axis} inputmode="numeric" aria-label="${esc(label)}" title="${esc(tt('frame.size-keys'))}">
      <span class="tk-frame__steps">${arrow(1, names[0]!)}${arrow(-1, names[1]!)}</span>
    </span>`;
}

export const frameBarHtml = (device: string, breakpoints: readonly Breakpoint[]) => `
  ${segmented({ label: tt('frame.device'), value: device, iconOnly: true, attrs: 'data-devices', options: Object.entries(DEVICES).map(([id, item]) => ({ value: id, label: tt(`device.${id}`), icon: item.icon })) })}
  <span class="tk-divider"></span>
  <div class="tk-frame__breakpoints" role="group" aria-label="${esc(tt('frame.breakpoints'))}">${breakpoints.map(([name, min]) => `<button type="button" class="tk-frame__bp" data-width="${min}" aria-pressed="false">${esc(name)}<span>${min}</span></button>`).join('')}</div>
  <div class="tk-frame__size">
    ${stepperHtml('w', tt('frame.width'))}
    <span class="tk-text-muted">×</span>
    ${stepperHtml('h', tt('frame.height'))}
    ${button({ label: tt('frame.rotate'), icon: 'rotate', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-rotate' })}
  </div>
  <div class="tk-frame__zoom">
    ${button({ label: tt('zoom.out'), icon: 'minus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-zoom="-1"' })}
    <output class="tk-mono tk-text-secondary tk-frame__zoom-value"></output>
    ${button({ label: tt('zoom.in'), icon: 'plus', variant: 'ghost', size: 'sm', iconOnly: true, attrs: 'data-zoom="1"' })}
    ${button({ label: tt('zoom.fit'), icon: 'fit', variant: 'quiet', size: 'sm', attrs: 'data-zoom="0"' })}
  </div>`;
