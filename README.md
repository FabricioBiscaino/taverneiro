# Cópia para Discloud

Esta cópia adapta o Taverneiro para Linux, painel HTTPS e dados persistentes. Consulte [DISCLOUD.md](DISCLOUD.md). A instalação original em `E:\Projetos\FabricioDBA\Taverneiro` permanece separada.

# Taverneiro

Bot em português para a comunidade **Taverna do Norte**, com painel exclusivo de administradores, XP, quiz, música, eventos, atendimento, promoções Steam/Epic e divulgação de streamers.

**Versão: 3.5.0** · Node.js 24 · Windows para o cofre e execução em segundo plano.

## Instalação e atualização

Consulte [LEIA-ME.md](LEIA-ME.md) para instalação, permissões e configuração. Baixe os pacotes prontos em [Releases](https://github.com/FabricioDBA/taverneiro/releases/latest).

- Instalação existente: use o ZIP `atualizacao-completa-2.x-para-3.5.0.zip` com bot e painel parados, backup externo e preservando **data, runtime.json e config.json**.
- Primeira instalação: use `taverneiro-v3.5.0-completo.zip`.
- Ao clonar este código, copie `config.example.json` para `config.json` antes de configurar a instalação. O exemplo vem da distribuição sanitizada; confira os IDs no painel.
- Nunca envie token, Client Secret, banco, backups ou configurações privadas para o repositório. Credenciais são configuradas localmente no cofre.

## Atualizador do painel

Após instalar a versão 3.5.0, abra **Atualizações** e configure `FabricioDBA/taverneiro`. Repositório privado exige token refinado restrito a este repositório, com **Contents: Read-only**. Consultas automáticas só avisam; a instalação exige revisão e confirmação.

Publique versões estáveis com tag `vX.Y.Z`, pacote oficial de atualização com manifesto e anexo no formato `atualizacao-completa-2.x-para-X.Y.Z.zip`. ZIPs automáticos de código-fonte não são pacotes de atualização. Não renomeie o pacote oficial.

## Manutenção

[Guia de funções](GUIA-DE-FUNCOES.md)

A publicação no GitHub não instala o bot na hospedagem. Nunca use o bot real para executar testes de manutenção.

## Aventuras Esquecidas

Indicações de jogos da biblioteca, participação por seletores, votação com prazo e organização do resultado em grupo e agenda. Configure a nova seção do painel e use `/aventura abrir`. A função começa pausada até escolher o destino e ativá-la. Consulte o LEIA-ME da versão 3.5.0.
