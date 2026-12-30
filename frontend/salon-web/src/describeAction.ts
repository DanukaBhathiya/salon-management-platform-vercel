/** "salon.booking_settings_updated" becomes "Salon: booking settings updated". */
export function describeAction(action: string): string {
  const words = action.replace('.', ': ').replace(/[_-]/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
