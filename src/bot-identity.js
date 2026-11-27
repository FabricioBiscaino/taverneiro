/** Identidade pública. Mantém IDs da aplicação, credenciais e caminhos de instalação existentes. */
export const BOT_NAME = 'Taverneiro';
export const BOT_DESCRIPTION =
  'Taverneiro da Taverna do Norte: promoções Steam e Epic Games, música, boas-vindas, participação, moderação e auditoria. Comandos em português do Brasil.';

export async function syncBotIdentity(client, log = console.error, options = {}) {
  const description = BOT_DESCRIPTION.replaceAll(BOT_NAME, options.identidade?.nome || BOT_NAME);
  // Cada alteração é independente: uma recusa/limite do Discord não impede o funcionamento.
  try {
    if (client.user.username !== (options.identidade?.nome || BOT_NAME))
      await client.user.setUsername(options.identidade?.nome || BOT_NAME);
  } catch {
    log(
      new Error(
        'Não foi possível mudar o nome do bot para Taverneiro. Confira o perfil no Developer Portal; o Discord pode limitar alterações de nome.',
      ),
    );
  }
  try {
    const app = client.application;
    if (typeof app.description !== 'string') await app.fetch();
    if (app.description !== description) await app.edit({ description });
  } catch {
    log(
      new Error(
        'Não foi possível atualizar a descrição da aplicação. Confira as informações no Developer Portal.',
      ),
    );
  }
}

export async function syncBotNickname(guild, log = console.error, options = {}) {
  try {
    const me = guild.members.me ?? (await guild.members.fetchMe());
    // Sem apelido, o nome global já é usado. Só corrige apelidos que ocultam o nome novo.
    if (me.nickname && me.nickname !== (options.identidade?.nome || BOT_NAME))
      await me.setNickname(options.identidade?.nome || BOT_NAME);
  } catch {
    log(
      new Error(
        'Não foi possível atualizar o apelido do bot. Defina Taverneiro no perfil do servidor ou permita Alterar apelido ao bot.',
      ),
    );
  }
}
