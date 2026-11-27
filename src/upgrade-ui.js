/** Componentes nativos de participação. Tokens e autoria são conferidos antes de toda ação. */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
export function actionButtons(token, actions) {
  return [
    new ActionRowBuilder().addComponents(
      ...actions
        .slice(0, 5)
        .map(([id, label, style = ButtonStyle.Primary]) =>
          new ButtonBuilder()
            .setCustomId(`up:${token}:${id}`)
            .setLabel(label.slice(0, 80))
            .setStyle(style),
        ),
    ),
  ];
}
export function actionForm(token, title, fields) {
  return new ModalBuilder()
    .setCustomId(`uf:${token}`)
    .setTitle(title.slice(0, 45))
    .addComponents(
      ...fields.map(([id, label, max = 300, required = true, placeholder = '']) =>
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId(id)
            .setLabel(label.slice(0, 45))
            .setStyle(TextInputStyle.Short)
            .setRequired(required)
            .setMaxLength(max)
            .setPlaceholder(placeholder),
        ),
      ),
    );
}
export const field = (i, name) => String(i.fields.getTextInputValue(name) ?? '').trim();
