// Walkthru stand-in for Survey's src/components/ValueSelect.jsx (KAL-990):
// the same pill and menu, from Walkthru's own setting pill. Walkthru's own
// file, never synced.
import { MenuOption, PillMenu } from '@/components/viewer/markup-style-controls';

/**
 * @param {{ value: any, onChange?: (value: any) => void, options: ReadonlyArray<{ value: any, label: any }>, label: string,
 *   look?: 'field' | 'pill', size?: 'sm', menuClassName?: string }} props
 */
export default function ValueSelect({ value, onChange, options, label, look = undefined, size = undefined, menuClassName = undefined }) {
  const picked = options.find((option) => option.value === value);
  return (
    <div className={look === 'field' ? `pill-select pill-select--field${size ? ` pill-select--${size}` : ''}` : 'pill-select'}>
      <PillMenu label={label} value={picked?.label ?? ''} width="100%" menuAsWide menuClassName={menuClassName}>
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
    </div>
  );
}
