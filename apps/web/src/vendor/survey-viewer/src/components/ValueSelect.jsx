// Walkthru stand-in for Survey's src/components/ValueSelect.jsx (KAL-990):
// the same pill and menu, from Walkthru's own setting pill. Walkthru's own
// file, never synced.
import { MenuOption, PillMenu } from '@/components/viewer/markup-style-controls';

export default function ValueSelect({ value, onChange, options, label, menuClassName }) {
  const picked = options.find((option) => option.value === value);
  return (
    <PillMenu label={label} value={picked?.label ?? ''} width="100%" menuAsWide menuClassName={menuClassName ?? "value-select__menu--field"}>
      {(close) =>
        options.map((option) => (
          <MenuOption
            key={option.value}
            active={option.value === value}
            onPick={() => {
              if (option.value !== value) onChange?.(option.value);
              close();
            }}
          >
            {option.label}
          </MenuOption>
        ))
      }
    </PillMenu>
  );
}
