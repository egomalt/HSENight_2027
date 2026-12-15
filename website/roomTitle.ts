// The schedule API and existing local drafts use the original room identifier.
export function roomTitle(name: string) {
  return name === 'Свободная зона' ? 'Холл' : name;
}
