require("dotenv").config();

const { REST, Routes, SlashCommandBuilder } = require("discord.js");

const commands = [
    new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Cek apakah bot aktif")
    .toJSON(),

    new SlashCommandBuilder()
    .setName("setup-panel")
    .setDescription("Membuat admin panel LuciVoid Store")
    .toJSON(),

    new SlashCommandBuilder()
    .setName("setup-ticket")
    .setDescription("Membuat panel request custom order")
    .toJSON(),

    new SlashCommandBuilder()
    .setName("setup-rules")
    .setDescription("Membuat panel rules dengan tombol accept")
    .toJSON(),

    new SlashCommandBuilder()
    .setName("setup-roles")
    .setDescription("Membuat panel pemilihan role member")
    .toJSON(),

    new SlashCommandBuilder()
    .setName("setup-started")
    .setDescription("Membuat panel get started untuk member baru")
    .toJSON(),
];

const rest = new REST({ version: "10" }).setToken(process.env.BOT_TOKEN);

async function deployCommands() {
  try {
    console.log("⏳ Mendaftarkan slash command...");

    await rest.put(
      Routes.applicationGuildCommands(
        process.env.CLIENT_ID,
        process.env.GUILD_ID
      ),
      { body: commands }
    );

    console.log("✅ Slash command berhasil didaftarkan.");
  } catch (error) {
    console.error("❌ Gagal mendaftarkan slash command:");
    console.error(error);
  }
}

deployCommands();