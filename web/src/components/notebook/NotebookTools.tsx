import { Icon, type IconName } from '../Icon';
import { useSound } from '../../sound/soundContext';
import './Notebook.css';

interface NotebookToolsProps {
  readonly canUndo: boolean;
  readonly canClear: boolean;
  readonly eraser: boolean;
  readonly onUndo: () => void;
  readonly onToggleEraser: () => void;
  readonly onClear: () => void;
}

function Tool({ icon, label, testId, disabled = false, pressed, onPress }: { icon: IconName; label: string; testId: string; disabled?: boolean; pressed?: boolean; onPress: () => void }) {
  const { play } = useSound();
  return (
    <button
      type="button"
      className="notebook-tool"
      data-testid={testId}
      aria-pressed={pressed}
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (disabled) return;
        play('tap');
        onPress();
      }}
    >
      <Icon name={icon} />
      <span className="notebook-tool-label">{label}</span>
    </button>
  );
}

/**
 * 되돌리기 / 지우개 / 전체 지움 (dictation-game.md 4-1절 3번, sentence-dictation-v2.md 3-2절). "전체 지움" asks nothing:
 * "되돌리기" brings the writing back. A disabled tool stays focusable (aria-disabled) so the row never jumps.
 */
export function NotebookTools({ canUndo, canClear, eraser, onUndo, onToggleEraser, onClear }: NotebookToolsProps) {
  return (
    <div className="notebook-tools" role="group" aria-label="쓰기 도구">
      <Tool icon="undo" label="되돌리기" testId="tool-undo" disabled={!canUndo} onPress={onUndo} />
      <Tool icon="eraser" label="지우개" testId="tool-eraser" pressed={eraser} onPress={onToggleEraser} />
      <Tool icon="sweep" label="전체 지움" testId="tool-clear" disabled={!canClear} onPress={onClear} />
    </div>
  );
}
