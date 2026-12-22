import { MAX_DICE, type Choice } from "@/lib/game";
import { EqualsIcon, MinusIcon, PlusIcon } from "./icons";

interface DiceChoicesProps {
  label: string;
  /** Dice held before the choice. */
  diceCount: number;
  selected: Choice;
  /** Fewest dice the choice may leave. */
  min: number;
  onChoose: (choice: Choice) => void;
}

/** Lose one, keep, or gain one die. */
export function DiceChoices({ label, diceCount, selected, min, onChoose }: DiceChoicesProps) {
  const atMin = diceCount <= min;
  const atMax = diceCount >= MAX_DICE;
  const options = [
    { choice: -1, text: atMin ? `Mínimo ${min}` : "Tirar um", Icon: MinusIcon, disabled: atMin },
    { choice: 0, text: "Manter", Icon: EqualsIcon, disabled: false },
    { choice: 1, text: atMax ? `Máximo ${MAX_DICE}` : "Pôr um", Icon: PlusIcon, disabled: atMax },
  ] as const;
  return (
    <div className="choices" role="group" aria-label={label}>
      {options.map(({ choice, text, Icon, disabled }) => (
        <button
          key={choice}
          type="button"
          className="choice"
          aria-pressed={selected === choice}
          disabled={disabled}
          onClick={() => onChoose(choice)}
        >
          <Icon />
          <span>{text}</span>
        </button>
      ))}
    </div>
  );
}
