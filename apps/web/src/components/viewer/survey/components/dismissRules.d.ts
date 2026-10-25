export function registerLightPopover(entry: {
  kind?: string;
  close: (event?: Event) => void;
  contains: (target: EventTarget | null) => boolean;
  typingField?: () => HTMLElement | null;
  endTyping?: (event?: Event) => void;
  passes?: (target: EventTarget | null) => boolean;
  escape?: boolean;
}): () => void;

export function watchLightPopover(entry: {
  close: (event?: Event) => void;
  contains: (target: EventTarget | null) => boolean;
  escape?: boolean;
}): () => void;
