/**
 * Standard chat media card size — shared by photo previews (SmartChatImage)
 * and document / PDF cards so every attachment lines up the same in all tabs.
 */
export const CHAT_MEDIA_CARD_PREVIEW_H = 180;
export const CHAT_MEDIA_CARD_RADIUS = 14;

export function chatMediaCardWidth(viewportWidth: number): number {
  return Math.round(Math.min(340, Math.max(240, viewportWidth * 0.68)));
}
