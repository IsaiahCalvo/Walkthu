// Walkthru stand-in for Survey's src/components/ValueSelect.jsx (KAL-990):
// the same pill and menu, from Walkthru's own setting pill. Walkthru's own
// file, never synced.
import { MenuOption, PillMenu } from '@/components/viewer/markup-style-controls';

export default function ValueSelect({ value, onChange, options, label, className = '', menuClassName = '' }) {
  const picked = options.find((option) => option.value === value);
  const pill = (
    <PillMenu label={label} value={picked?.label ?? ''} width="100%" menuAsWide menuClassName={`value-select__menu ${menuClassName}`}>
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
  return className ? <div className={`${className} min-w-0 flex-1`}>{pill}</div> : pill;
}
