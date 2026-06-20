require("dotenv").config();

const { initDatabase, db } = require("./src/database/db");

const {
    Client,
    GatewayIntentBits,
    Partials,
    Events,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    PermissionFlagsBits,
    ChannelType,
} = require("discord.js");

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildVoiceStates,
    ],
    partials: [Partials.Channel],
});

function isAdmin(member) {
    const adminRoles = [
        process.env.OWNER_ROLE_ID,
        process.env.ADMIN_ROLE_ID,
        process.env.STAFF_ROLE_ID,
        process.env.SUPPORT_ROLE_ID,
    ].filter(Boolean);

    return member.roles.cache.some((role) => adminRoles.includes(role.id));
}

function isValidUrl(text) {
    try {
        const url = new URL(text);
        return url.protocol === "http:" || url.protocol === "https:";
    } catch {
        return false;
    }
}

client.once(Events.ClientReady, (readyClient) => {
    initDatabase();
    console.log(`✅ Bot online sebagai ${readyClient.user.tag}`);

    autoCancelExpiredOrders(client);

    setInterval(() => {
        autoCancelExpiredOrders(client);
    }, 10 * 60 * 1000);
});

// =======================
// AUTO CANCEL EXPIRED ORDERS
// =======================
async function autoCancelExpiredOrders(client) {
    const now = new Date().toISOString();

    const expiredOrders = db
        .prepare(
            `
      SELECT *
      FROM orders
      WHERE status = 'waiting_payment'
        AND payment_status = 'unpaid'
        AND payment_due_at IS NOT NULL
        AND payment_due_at <= ?
    `
        )
        .all(now);

    if (expiredOrders.length === 0) return;

    for (const order of expiredOrders) {
        db.prepare(
            `
      UPDATE orders
      SET status = 'cancelled',
          payment_status = 'expired'
      WHERE id = ?
    `
        ).run(order.id);

        db.prepare(
            `
      UPDATE invoices
      SET status = 'cancelled'
      WHERE order_id = ?
    `
        ).run(order.id);

        db.prepare(
            `
      UPDATE cart_items
      SET status = 'cancelled'
      WHERE ticket_channel_id = ?
        AND status = 'checked_out'
    `
        ).run(order.ticket_channel_id);

        const guild = client.guilds.cache.get(process.env.GUILD_ID);
        if (!guild) continue;

        const member = await guild.members.fetch(order.user_id).catch(() => null);

        if (member && process.env.WAITING_PAYMENT_ROLE_ID) {
            await member.roles
                .remove(process.env.WAITING_PAYMENT_ROLE_ID)
                .catch(() => { });
        }

        const ticketChannel = guild.channels.cache.get(order.ticket_channel_id);

        if (ticketChannel) {
            await ticketChannel
                .send({
                    embeds: [
                        new EmbedBuilder()
                            .setTitle("⏰ Invoice Expired")
                            .setDescription(
                                "Order ini otomatis dibatalkan karena pembayaran tidak dikonfirmasi dalam batas waktu **1x24 jam**."
                            )
                            .addFields(
                                {
                                    name: "Order ID",
                                    value: `#${order.id}`,
                                    inline: true,
                                },
                                {
                                    name: "Status",
                                    value: "CANCELLED / EXPIRED",
                                    inline: true,
                                }
                            )
                            .setColor(0xed4245)
                            .setTimestamp(),
                    ],
                })
                .catch(() => { });
        }

        const paymentLogChannel = guild.channels.cache.get(
            process.env.PAYMENT_LOG_CHANNEL_ID
        );

        if (paymentLogChannel) {
            await paymentLogChannel
                .send({
                    embeds: [
                        new EmbedBuilder()
                            .setTitle("⏰ Invoice Auto Cancelled")
                            .setDescription(
                                "Invoice otomatis dibatalkan karena melewati batas pembayaran."
                            )
                            .addFields(
                                {
                                    name: "Order ID",
                                    value: `#${order.id}`,
                                    inline: true,
                                },
                                {
                                    name: "Customer",
                                    value: `<@${order.user_id}>`,
                                    inline: true,
                                },
                                {
                                    name: "Produk",
                                    value: order.product_name || "-",
                                    inline: false,
                                },
                                {
                                    name: "Total",
                                    value: `Rp${Number(order.budget || 0).toLocaleString("id-ID")}`,
                                    inline: true,
                                },
                                {
                                    name: "Status",
                                    value: "EXPIRED",
                                    inline: true,
                                }
                            )
                            .setColor(0xed4245)
                            .setTimestamp(),
                    ],
                })
                .catch(() => { });
        }

        console.log(`⏰ Order #${order.id} otomatis expired.`);
    }
}

// =======================
// WELCOME MEMBER HANDLER
// =======================
client.on(Events.GuildMemberAdd, async (member) => {
    const welcomeChannel = member.guild.channels.cache.get(
        process.env.WELCOME_CHANNEL_ID
    );

    const welcomeEmbed = new EmbedBuilder()
        .setTitle("👋 Welcome to LuciVoid Studio")
        .setDescription(
            `Halo ${member}, selamat datang di **LuciVoid Studio**!\n\n` +
            "Di server ini kamu bisa menemukan berbagai kebutuhan Roblox seperti:\n\n" +
            "⚙️ **Roblox System**\n" +
            "🗺️ **Roblox Map**\n" +
            "📦 **Roblox Asset**\n" +
            "📝 **Custom Roblox Development**\n\n" +
            "Silakan baca rules, pilih role, lalu cek catalog atau buka ticket jika ingin request custom."
        )
        .addFields(
            {
                name: "📌 Langkah Awal",
                value:
                    "1. Baca rules server\n" +
                    "2. Pilih role sesuai kebutuhan\n" +
                    "3. Cek catalog produk\n" +
                    "4. Buka ticket jika ingin order/request custom",
                inline: false,
            },
            {
                name: "🛒 Mau beli produk?",
                value: "Silakan cek channel catalog untuk melihat produk yang tersedia.",
                inline: false,
            },
            {
                name: "📝 Mau request custom?",
                value: "Silakan buka channel open-ticket untuk request custom order.",
                inline: false,
            }
        )
        .setColor(0x2b2d31)
        .setThumbnail(member.user.displayAvatarURL({ dynamic: true }))
        .setFooter({ text: "LuciVoid Studio • Roblox Store System" })
        .setTimestamp();

    if (welcomeChannel) {
        await welcomeChannel.send({
            content: `👋 Selamat datang ${member}!`,
            embeds: [welcomeEmbed],
        });
    }

    await member
        .send({
            embeds: [
                new EmbedBuilder()
                    .setTitle("👋 Welcome to LuciVoid Studio")
                    .setDescription(
                        `Halo **${member.user.username}**, selamat datang di LuciVoid Studio!\n\n` +
                        "Langkah pertama yang bisa kamu lakukan:\n\n" +
                        "📜 Baca rules server\n" +
                        "🎭 Pilih role\n" +
                        "📦 Cek catalog produk\n" +
                        "🎫 Buka ticket jika ingin request custom\n\n" +
                        "Semoga kamu menemukan produk Roblox yang kamu butuhkan."
                    )
                    .setColor(0x2b2d31)
                    .setFooter({ text: "LuciVoid Studio" })
                    .setTimestamp(),
            ],
        })
        .catch(() => {
            console.log(`⚠️ Tidak bisa mengirim DM ke ${member.user.tag}`);
        });
});

// =======================
// SLASH COMMAND HANDLER
// =======================
client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand()) return;

    if (interaction.commandName === "ping") {
        return interaction.reply("Pong! LuciVoid Store Bot aktif ✅");
    }

    if (interaction.commandName === "setup-panel") {
        if (!isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak punya akses untuk menggunakan command ini.",
                ephemeral: true,
            });
        }

        const embed = new EmbedBuilder()
            .setTitle("🎮 LuciVoid Store Admin Panel")
            .setDescription(
                "Kelola sistem jualan Roblox kamu dari panel ini.\n\n" +
                "Gunakan tombol di bawah untuk mengatur produk, order, invoice, FAQ, testimoni, dan announcement."
            )
            .addFields(
                {
                    name: "📦 Produk",
                    value: "Tambah, lihat, edit, dan hapus produk katalog.",
                    inline: false,
                },
                {
                    name: "🎫 Order",
                    value: "Pantau order dari ticket customer.",
                    inline: false,
                },
                {
                    name: "🧾 Invoice",
                    value: "Buat dan cek pembayaran customer.",
                    inline: false,
                },
                {
                    name: "📢 Konten",
                    value: "Kelola FAQ, testimoni, dan announcement.",
                    inline: false,
                }
            )
            .setColor(0x2b2d31)
            .setFooter({ text: "LuciVoid Studio • Roblox Store System" });

        const row1 = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("admin_products")
                .setLabel("Kelola Produk")
                .setEmoji("📦")
                .setStyle(ButtonStyle.Primary),

            new ButtonBuilder()
                .setCustomId("admin_orders")
                .setLabel("Lihat Order")
                .setEmoji("🎫")
                .setStyle(ButtonStyle.Secondary),

            new ButtonBuilder()
                .setCustomId("admin_invoices")
                .setLabel("Invoice")
                .setEmoji("🧾")
                .setStyle(ButtonStyle.Secondary)
        );

        const row2 = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("admin_faq")
                .setLabel("FAQ")
                .setEmoji("❓")
                .setStyle(ButtonStyle.Secondary),

            new ButtonBuilder()
                .setCustomId("admin_testimonials")
                .setLabel("Testimoni")
                .setEmoji("⭐")
                .setStyle(ButtonStyle.Secondary),

            new ButtonBuilder()
                .setCustomId("admin_announcement")
                .setLabel("Announcement")
                .setEmoji("📢")
                .setStyle(ButtonStyle.Success)
        );

        await interaction.reply({
            content: "✅ Admin panel berhasil dibuat.",
            ephemeral: true,
        });

        return interaction.channel.send({
            embeds: [embed],
            components: [row1, row2],
        });
    }
    if (interaction.commandName === "setup-ticket") {
        if (!isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak punya akses untuk menggunakan command ini.",
                ephemeral: true,
            });
        }

        const embed = new EmbedBuilder()
            .setTitle("📝 Request Custom Order")
            .setDescription(
                "Klik tombol di bawah untuk membuat ticket request custom.\n\n" +
                "Gunakan fitur ini jika kamu ingin request dibuatkan sistem, map, aset, atau fitur Roblox yang belum tersedia di katalog."
            )
            .addFields(
                {
                    name: "📌 Alur Request Custom",
                    value:
                        "1. Buka ticket request\n" +
                        "2. Isi form request custom\n" +
                        "3. Admin cek detail request\n" +
                        "4. Harga dan deadline dinegosiasikan di ticket\n" +
                        "5. Pembayaran dilakukan setelah kesepakatan",
                    inline: false,
                }
            )
            .setColor(0x2b2d31)
            .setFooter({ text: "LuciVoid Studio • Custom Request System" });

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("open_custom_ticket")
                .setLabel("Request Custom Order")
                .setEmoji("📝")
                .setStyle(ButtonStyle.Success)
        );

        await interaction.reply({
            content: "✅ Panel request custom berhasil dibuat.",
            ephemeral: true,
        });

        return interaction.channel.send({
            embeds: [embed],
            components: [row],
        });
    }
    if (interaction.commandName === "setup-rules") {
        if (!isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak punya akses untuk menggunakan command ini.",
                ephemeral: true,
            });
        }

        const embed = new EmbedBuilder()
            .setTitle("📜 LuciVoid Studio Rules")
            .setDescription(
                "Sebelum menggunakan server ini, mohon baca dan patuhi rules berikut."
            )
            .addFields(
                {
                    name: "1. Dilarang Spam",
                    value: "Jangan mengirim pesan berulang, flood chat, atau mention berlebihan.",
                    inline: false,
                },
                {
                    name: "2. Dilarang Scam / Penipuan",
                    value: "Segala bentuk penipuan, fake payment, atau transaksi di luar aturan server dilarang.",
                    inline: false,
                },
                {
                    name: "3. Hormati Staff dan Member",
                    value: "Gunakan bahasa yang sopan dan jangan menyerang member lain.",
                    inline: false,
                },
                {
                    name: "4. Dilarang Sebar File Berbayar",
                    value: "Produk yang dibeli hanya untuk buyer terkait dan tidak boleh disebarkan ulang.",
                    inline: false,
                },
                {
                    name: "5. Gunakan Channel Sesuai Fungsi",
                    value: "Order melalui catalog/ticket, pertanyaan melalui help channel, dan diskusi umum di community.",
                    inline: false,
                },
                {
                    name: "6. Pembayaran Produk Katalog",
                    value: "Produk katalog wajib dibayar maksimal 1x24 jam setelah checkout.",
                    inline: false,
                }
            )
            .setColor(0x2b2d31)
            .setFooter({ text: "Klik tombol di bawah jika kamu setuju dengan rules server." });

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("accept_rules")
                .setLabel("Saya Setuju")
                .setEmoji("✅")
                .setStyle(ButtonStyle.Success)
        );

        await interaction.reply({
            content: "✅ Panel rules berhasil dibuat.",
            ephemeral: true,
        });

        return interaction.channel.send({
            embeds: [embed],
            components: [row],
        });
    }
    if (interaction.commandName === "setup-roles") {
        if (!isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak punya akses untuk menggunakan command ini.",
                ephemeral: true,
            });
        }

        const embed = new EmbedBuilder()
            .setTitle("🎭 Pilih Role Kamu")
            .setDescription(
                "Pilih role sesuai minat dan kebutuhan kamu di **LuciVoid Studio**.\n\n" +
                "Kamu bisa memilih lebih dari satu role jika memang sesuai."
            )
            .addFields(
                {
                    name: "🎮 Roblox Creator",
                    value: "Untuk kamu yang membuat game, map, asset, atau project Roblox.",
                    inline: false,
                },
                {
                    name: "💻 Developer",
                    value: "Untuk kamu yang tertarik dengan scripting, sistem, dan pengembangan Roblox.",
                    inline: false,
                },
                {
                    name: "📢 Product Updates",
                    value: "Untuk mendapatkan info update produk LuciVoid Studio.",
                    inline: false,
                },
                {
                    name: "🚀 New Releases",
                    value: "Untuk mendapatkan notifikasi produk baru.",
                    inline: false,
                },
                {
                    name: "📝 Custom Order Interest",
                    value: "Untuk kamu yang tertarik request custom system/map Roblox.",
                    inline: false,
                }
            )
            .setColor(0x2b2d31)
            .setFooter({
                text: "Pilih role melalui dropdown di bawah.",
            });

        const menu = new StringSelectMenuBuilder()
            .setCustomId("select_member_roles")
            .setPlaceholder("Pilih role kamu")
            .setMinValues(1)
            .setMaxValues(5)
            .addOptions(
                new StringSelectMenuOptionBuilder()
                    .setLabel("Roblox Creator")
                    .setDescription("Saya membuat project Roblox")
                    .setValue("roblox_creator")
                    .setEmoji("🎮"),

                new StringSelectMenuOptionBuilder()
                    .setLabel("Developer")
                    .setDescription("Saya tertarik scripting/development")
                    .setValue("developer")
                    .setEmoji("💻"),

                new StringSelectMenuOptionBuilder()
                    .setLabel("Product Updates")
                    .setDescription("Saya ingin info update produk")
                    .setValue("product_updates")
                    .setEmoji("📢"),

                new StringSelectMenuOptionBuilder()
                    .setLabel("New Releases")
                    .setDescription("Saya ingin notifikasi produk baru")
                    .setValue("new_releases")
                    .setEmoji("🚀"),

                new StringSelectMenuOptionBuilder()
                    .setLabel("Custom Order Interest")
                    .setDescription("Saya tertarik request custom order")
                    .setValue("custom_order")
                    .setEmoji("📝")
            );

        const row = new ActionRowBuilder().addComponents(menu);

        await interaction.reply({
            content: "✅ Panel role berhasil dibuat.",
            ephemeral: true,
        });

        return interaction.channel.send({
            embeds: [embed],
            components: [row],
        });
    }
    if (interaction.commandName === "setup-started") {
        if (!isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak punya akses untuk menggunakan command ini.",
                ephemeral: true,
            });
        }

        const embed = new EmbedBuilder()
            .setTitle("🎯 Get Started")
            .setDescription(
                "Selamat datang di **LuciVoid Studio**.\n\n" +
                "Pilih tujuan kamu supaya lebih mudah menemukan channel yang sesuai."
            )
            .addFields(
                {
                    name: "🛒 Mau Beli Produk",
                    value: "Cek catalog untuk melihat system, map, dan asset Roblox yang tersedia.",
                    inline: false,
                },
                {
                    name: "📝 Mau Request Custom",
                    value: "Buka ticket untuk request pembuatan system/map Roblox sesuai kebutuhan kamu.",
                    inline: false,
                },
                {
                    name: "💬 Mau Bertanya",
                    value: "Gunakan ticket atau channel support untuk bertanya sebelum order.",
                    inline: false,
                }
            )
            .setColor(0x2b2d31)
            .setFooter({
                text: "Klik tombol di bawah sesuai kebutuhan kamu.",
            });

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("started_catalog")
                .setLabel("Mau Beli Produk")
                .setEmoji("🛒")
                .setStyle(ButtonStyle.Primary),

            new ButtonBuilder()
                .setCustomId("started_custom")
                .setLabel("Request Custom")
                .setEmoji("📝")
                .setStyle(ButtonStyle.Success),

            new ButtonBuilder()
                .setCustomId("started_question")
                .setLabel("Mau Bertanya")
                .setEmoji("💬")
                .setStyle(ButtonStyle.Secondary)
        );

        await interaction.reply({
            content: "✅ Panel get started berhasil dibuat.",
            ephemeral: true,
        });

        return interaction.channel.send({
            embeds: [embed],
            components: [row],
        });
    }
});

// =======================
// BUTTON HANDLER
// =======================
client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isButton()) return;

    // =======================
    // PUBLIC BUTTON: ORDER DARI CATALOG
    // =======================
    if (interaction.customId.startsWith("order_product_")) {
        const productId = interaction.customId.replace("order_product_", "");

        const product = db
            .prepare("SELECT * FROM products WHERE id = ?")
            .get(productId);

        if (!product) {
            return interaction.reply({
                content: "❌ Produk tidak ditemukan di database.",
                ephemeral: true,
            });
        }

        let ticket = db
            .prepare("SELECT * FROM tickets WHERE user_id = ? AND status = 'open'")
            .get(interaction.user.id);

        let ticketChannel = null;

        if (ticket) {
            ticketChannel = interaction.guild.channels.cache.get(ticket.channel_id);
        }

        if (!ticket || !ticketChannel) {
            const permissionOverwrites = [
                {
                    id: interaction.guild.id,
                    deny: [PermissionFlagsBits.ViewChannel],
                },
                {
                    id: interaction.user.id,
                    allow: [
                        PermissionFlagsBits.ViewChannel,
                        PermissionFlagsBits.SendMessages,
                        PermissionFlagsBits.ReadMessageHistory,
                        PermissionFlagsBits.AttachFiles,
                    ],
                },
                {
                    id: client.user.id,
                    allow: [
                        PermissionFlagsBits.ViewChannel,
                        PermissionFlagsBits.SendMessages,
                        PermissionFlagsBits.ReadMessageHistory,
                        PermissionFlagsBits.ManageChannels,
                        PermissionFlagsBits.ManageRoles,
                    ],
                },
            ];

            if (process.env.OWNER_ROLE_ID) {
                permissionOverwrites.push({
                    id: process.env.OWNER_ROLE_ID,
                    allow: [
                        PermissionFlagsBits.ViewChannel,
                        PermissionFlagsBits.SendMessages,
                        PermissionFlagsBits.ReadMessageHistory,
                        PermissionFlagsBits.ManageMessages,
                    ],
                });
            }

            if (process.env.ADMIN_ROLE_ID) {
                permissionOverwrites.push({
                    id: process.env.ADMIN_ROLE_ID,
                    allow: [
                        PermissionFlagsBits.ViewChannel,
                        PermissionFlagsBits.SendMessages,
                        PermissionFlagsBits.ReadMessageHistory,
                        PermissionFlagsBits.ManageMessages,
                    ],
                });
            }

            if (process.env.STAFF_ROLE_ID) {
                permissionOverwrites.push({
                    id: process.env.STAFF_ROLE_ID,
                    allow: [
                        PermissionFlagsBits.ViewChannel,
                        PermissionFlagsBits.SendMessages,
                        PermissionFlagsBits.ReadMessageHistory,
                        PermissionFlagsBits.ManageMessages,
                    ],
                });
            }

            if (process.env.SUPPORT_ROLE_ID) {
                permissionOverwrites.push({
                    id: process.env.SUPPORT_ROLE_ID,
                    allow: [
                        PermissionFlagsBits.ViewChannel,
                        PermissionFlagsBits.SendMessages,
                        PermissionFlagsBits.ReadMessageHistory,
                        PermissionFlagsBits.ManageMessages,
                    ],
                });
            }

            ticketChannel = await interaction.guild.channels.create({
                name: `ticket-order-${interaction.user.username}`,
                type: ChannelType.GuildText,
                permissionOverwrites,
            });

            const ticketResult = db
                .prepare(`
          INSERT INTO tickets (user_id, username, channel_id, status)
          VALUES (?, ?, ?, ?)
        `)
                .run(
                    interaction.user.id,
                    interaction.user.username,
                    ticketChannel.id,
                    "open"
                );

            ticket = {
                id: ticketResult.lastInsertRowid,
                user_id: interaction.user.id,
                username: interaction.user.username,
                channel_id: ticketChannel.id,
                status: "open",
            };

            const ticketLogChannel = interaction.guild.channels.cache.get(
                process.env.TICKET_LOG_CHANNEL_ID
            );

            if (ticketLogChannel) {
                ticketLogChannel.send({
                    embeds: [
                        new EmbedBuilder()
                            .setTitle("🎫 Ticket Dibuka")
                            .addFields(
                                {
                                    name: "Customer",
                                    value: `${interaction.user}`,
                                    inline: true,
                                },
                                {
                                    name: "Channel",
                                    value: `${ticketChannel}`,
                                    inline: true,
                                }
                            )
                            .setColor(0x57f287)
                            .setTimestamp(),
                    ],
                });
            }
        }

        db.prepare(`
      INSERT INTO cart_items (
        ticket_channel_id,
        user_id,
        username,
        item_type,
        product_id,
        product_name,
        category,
        price,
        status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
            ticketChannel.id,
            interaction.user.id,
            interaction.user.username,
            "product",
            product.id,
            product.name,
            product.category,
            product.price,
            "cart"
        );

        const cartItems = db
            .prepare(
                "SELECT * FROM cart_items WHERE ticket_channel_id = ? AND status = 'cart'"
            )
            .all(ticketChannel.id);

        const totalPrice = cartItems.reduce((total, item) => {
            return total + (item.price || item.offered_budget || 0);
        }, 0);

        const cartText = cartItems
            .map((item, index) => {
                if (item.item_type === "product") {
                    return (
                        `**${index + 1}. ${item.product_name}**\n` +
                        `ID Item: #${item.id}\n` +
                        `Kategori: ${item.category}\n` +
                        `Harga: ${Number(item.price) === 0
                            ? "Free"
                            : `Rp${Number(item.price).toLocaleString("id-ID")}`
                        }`
                    );
                }

                return (
                    `**${index + 1}. Request Custom: ${item.request_name}**\n` +
                    `Budget: Rp${item.offered_budget.toLocaleString("id-ID")}`
                );
            })
            .join("\n\n");

        const cartEmbed = new EmbedBuilder()
            .setTitle("🛒 Keranjang Order LuciVoid")
            .setDescription(
                `Halo ${interaction.user}, produk berhasil ditambahkan ke keranjang.\n\n${cartText}`
            )
            .addFields(
                {
                    name: "Total Sementara",
                    value: `Rp${totalPrice.toLocaleString("id-ID")}`,
                    inline: true,
                },
                {
                    name: "Status",
                    value: "Belum Checkout",
                    inline: true,
                }
            )
            .setColor(0x2b2d31)
            .setFooter({
                text: "Produk katalog wajib dibayar maksimal 1x24 jam setelah checkout.",
            });

        const cartButtons1 = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("cart_add_product")
                .setLabel("Tambah Produk Lain")
                .setEmoji("➕")
                .setStyle(ButtonStyle.Primary),

            new ButtonBuilder()
                .setCustomId("cart_view")
                .setLabel("Lihat Keranjang")
                .setEmoji("🛒")
                .setStyle(ButtonStyle.Secondary)
        );

        const cartButtons2 = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("cart_remove_item")
                .setLabel("Hapus Item")
                .setEmoji("🗑️")
                .setStyle(ButtonStyle.Secondary),

            new ButtonBuilder()
                .setCustomId("cart_checkout")
                .setLabel("Checkout")
                .setEmoji("✅")
                .setStyle(ButtonStyle.Success),

            new ButtonBuilder()
                .setCustomId("close_ticket_cart")
                .setLabel("Close Ticket")
                .setEmoji("🔒")
                .setStyle(ButtonStyle.Danger)
        );

        await ticketChannel.send({
            content: `${interaction.user} ${process.env.ADMIN_ROLE_ID ? `<@&${process.env.ADMIN_ROLE_ID}>` : ""
                }`,
            embeds: [cartEmbed],
            components: [cartButtons1, cartButtons2],
        });

        const orderLogChannel = interaction.guild.channels.cache.get(
            process.env.ORDER_LOG_CHANNEL_ID
        );

        if (orderLogChannel) {
            orderLogChannel.send({
                embeds: [
                    new EmbedBuilder()
                        .setTitle("🛒 Produk Masuk Keranjang")
                        .addFields(
                            {
                                name: "Customer",
                                value: `${interaction.user}`,
                                inline: true,
                            },
                            {
                                name: "Produk",
                                value: product.name,
                                inline: true,
                            },
                            {
                                name: "Ticket",
                                value: `${ticketChannel}`,
                                inline: true,
                            }
                        )
                        .setColor(0x2b2d31)
                        .setTimestamp(),
                ],
            });
        }

        return interaction.reply({
            content: `✅ Produk **${product.name}** berhasil masuk keranjang. Silakan lanjut di ${ticketChannel}.`,
            ephemeral: true,
        });
    }

    // =======================
    // PUBLIC BUTTON: LIHAT KERANJANG
    // =======================
    if (interaction.customId === "cart_view") {
        const cartItems = db
            .prepare(
                "SELECT * FROM cart_items WHERE ticket_channel_id = ? AND status = 'cart'"
            )
            .all(interaction.channel.id);

        if (cartItems.length === 0) {
            return interaction.reply({
                content: "📭 Keranjang masih kosong.",
                ephemeral: true,
            });
        }

        const totalPrice = cartItems.reduce((total, item) => {
            return total + (item.price || item.offered_budget || 0);
        }, 0);

        const cartText = cartItems
            .map((item, index) => {
                if (item.item_type === "product") {
                    return (
                        `**${index + 1}. ${item.product_name}**\n` +
                        `ID Item: #${item.id}\n` +
                        `Kategori: ${item.category}\n` +
                        `Harga: ${Number(item.price) === 0
                            ? "Free"
                            : `Rp${Number(item.price).toLocaleString("id-ID")}`
                        }`
                    );
                }

                return (
                    `**${index + 1}. Request Custom: ${item.request_name}**\n` +
                    `Budget: Rp${item.offered_budget.toLocaleString("id-ID")}`
                );
            })
            .join("\n\n");

        const embed = new EmbedBuilder()
            .setTitle("🛒 Isi Keranjang")
            .setDescription(cartText)
            .addFields({
                name: "Total Sementara",
                value: `Rp${totalPrice.toLocaleString("id-ID")}`,
                inline: true,
            })
            .setColor(0x2b2d31);

        return interaction.reply({
            embeds: [embed],
            ephemeral: true,
        });
    }
    // =======================
    // PUBLIC BUTTON: CHECKOUT CART
    // =======================
    if (interaction.customId === "cart_checkout") {
        const ticket = db
            .prepare("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'")
            .get(interaction.channel.id);

        if (!ticket) {
            return interaction.reply({
                content: "❌ Checkout hanya bisa dilakukan di dalam ticket order.",
                ephemeral: true,
            });
        }

        if (interaction.user.id !== ticket.user_id && !isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak bisa checkout di ticket ini.",
                ephemeral: true,
            });
        }

        const cartItems = db
            .prepare(
                "SELECT * FROM cart_items WHERE ticket_channel_id = ? AND status = 'cart'"
            )
            .all(interaction.channel.id);

        if (cartItems.length === 0) {
            return interaction.reply({
                content: "📭 Keranjang masih kosong, belum bisa checkout.",
                ephemeral: true,
            });
        }

        const hasCustomRequest = cartItems.some(
            (item) => item.item_type === "custom_request"
        );

        if (hasCustomRequest) {
            return interaction.reply({
                content:
                    "❌ Checkout ini khusus untuk produk katalog. Request custom akan diproses lewat negosiasi admin.",
                ephemeral: true,
            });
        }

        const modal = new ModalBuilder()
            .setCustomId(`modal_checkout_cart_${ticket.id}`)
            .setTitle("Checkout Produk Katalog");

        const robloxUsernameInput = new TextInputBuilder()
            .setCustomId("checkout_roblox_username")
            .setLabel("Username Roblox")
            .setPlaceholder("Contoh: LuciVoidPlayer")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const robloxCommunityInput = new TextInputBuilder()
            .setCustomId("checkout_roblox_community")
            .setLabel("Komunitas Roblox")
            .setPlaceholder("Contoh: LuciVoid Community / nama grup Roblox")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const noteInput = new TextInputBuilder()
            .setCustomId("checkout_note")
            .setLabel("Catatan")
            .setPlaceholder("Contoh: Tolong kirim file setelah pembayaran")
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(false);

        modal.addComponents(
            new ActionRowBuilder().addComponents(robloxUsernameInput),
            new ActionRowBuilder().addComponents(robloxCommunityInput),
            new ActionRowBuilder().addComponents(noteInput)
        );

        return interaction.showModal(modal);
    }

    // =======================
    // PUBLIC BUTTON: REQUEST CUSTOM
    // =======================
    if (interaction.customId === "cart_request_custom") {
        const ticket = db
            .prepare("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'")
            .get(interaction.channel.id);

        if (!ticket) {
            return interaction.reply({
                content: "❌ Request custom hanya bisa dilakukan di dalam ticket order.",
                ephemeral: true,
            });
        }

        if (interaction.user.id !== ticket.user_id && !isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak bisa mengisi request custom di ticket ini.",
                ephemeral: true,
            });
        }

        const modal = new ModalBuilder()
            .setCustomId(`modal_request_custom_${ticket.id}`)
            .setTitle("Request Produk Custom");

        const robloxUsernameInput = new TextInputBuilder()
            .setCustomId("custom_roblox_username")
            .setLabel("Username Roblox")
            .setPlaceholder("Contoh: LuciVoidPlayer")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const robloxCommunityInput = new TextInputBuilder()
            .setCustomId("custom_roblox_community")
            .setLabel("Komunitas Roblox")
            .setPlaceholder("Contoh: LuciVoid Community / nama grup Roblox")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const requestNameInput = new TextInputBuilder()
            .setCustomId("custom_request_name")
            .setLabel("Nama Produk Request")
            .setPlaceholder("Contoh: Sistem Shop Premium / Map Cafe")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const descriptionInput = new TextInputBuilder()
            .setCustomId("custom_description")
            .setLabel("Deskripsi Request")
            .setPlaceholder("Jelaskan produk yang ingin dibuat")
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true);

        const budgetDeadlineInput = new TextInputBuilder()
            .setCustomId("custom_budget_deadline")
            .setLabel("Budget & Deadline Setelah Pembayaran")
            .setPlaceholder("Contoh: Budget 200000, deadline 7 hari setelah pembayaran")
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true);

        modal.addComponents(
            new ActionRowBuilder().addComponents(robloxUsernameInput),
            new ActionRowBuilder().addComponents(robloxCommunityInput),
            new ActionRowBuilder().addComponents(requestNameInput),
            new ActionRowBuilder().addComponents(descriptionInput),
            new ActionRowBuilder().addComponents(budgetDeadlineInput)
        );

        return interaction.showModal(modal);
    }
    // =======================
    // PUBLIC BUTTON: OPEN CUSTOM REQUEST TICKET
    // =======================
    if (interaction.customId === "open_custom_ticket") {
        let ticket = db
            .prepare("SELECT * FROM tickets WHERE user_id = ? AND status = 'open'")
            .get(interaction.user.id);

        let ticketChannel = null;

        if (ticket) {
            ticketChannel = interaction.guild.channels.cache.get(ticket.channel_id);
        }

        if (ticket && ticketChannel) {
            return interaction.reply({
                content: `❌ Kamu masih punya ticket yang terbuka: ${ticketChannel}`,
                ephemeral: true,
            });
        }

        const permissionOverwrites = [
            {
                id: interaction.guild.id,
                deny: [PermissionFlagsBits.ViewChannel],
            },
            {
                id: interaction.user.id,
                allow: [
                    PermissionFlagsBits.ViewChannel,
                    PermissionFlagsBits.SendMessages,
                    PermissionFlagsBits.ReadMessageHistory,
                    PermissionFlagsBits.AttachFiles,
                ],
            },
            {
                id: client.user.id,
                allow: [
                    PermissionFlagsBits.ViewChannel,
                    PermissionFlagsBits.SendMessages,
                    PermissionFlagsBits.ReadMessageHistory,
                    PermissionFlagsBits.ManageChannels,
                    PermissionFlagsBits.ManageRoles,
                ],
            },
        ];

        if (process.env.OWNER_ROLE_ID) {
            permissionOverwrites.push({
                id: process.env.OWNER_ROLE_ID,
                allow: [
                    PermissionFlagsBits.ViewChannel,
                    PermissionFlagsBits.SendMessages,
                    PermissionFlagsBits.ReadMessageHistory,
                    PermissionFlagsBits.ManageMessages,
                ],
            });
        }

        if (process.env.ADMIN_ROLE_ID) {
            permissionOverwrites.push({
                id: process.env.ADMIN_ROLE_ID,
                allow: [
                    PermissionFlagsBits.ViewChannel,
                    PermissionFlagsBits.SendMessages,
                    PermissionFlagsBits.ReadMessageHistory,
                    PermissionFlagsBits.ManageMessages,
                ],
            });
        }

        if (process.env.STAFF_ROLE_ID) {
            permissionOverwrites.push({
                id: process.env.STAFF_ROLE_ID,
                allow: [
                    PermissionFlagsBits.ViewChannel,
                    PermissionFlagsBits.SendMessages,
                    PermissionFlagsBits.ReadMessageHistory,
                    PermissionFlagsBits.ManageMessages,
                ],
            });
        }

        if (process.env.SUPPORT_ROLE_ID) {
            permissionOverwrites.push({
                id: process.env.SUPPORT_ROLE_ID,
                allow: [
                    PermissionFlagsBits.ViewChannel,
                    PermissionFlagsBits.SendMessages,
                    PermissionFlagsBits.ReadMessageHistory,
                    PermissionFlagsBits.ManageMessages,
                ],
            });
        }

        ticketChannel = await interaction.guild.channels.create({
            name: `request-custom-${interaction.user.username}`,
            type: ChannelType.GuildText,
            permissionOverwrites,
        });

        const ticketResult = db
            .prepare(`
        INSERT INTO tickets (user_id, username, channel_id, status)
        VALUES (?, ?, ?, ?)
      `)
            .run(
                interaction.user.id,
                interaction.user.username,
                ticketChannel.id,
                "open"
            );

        const embed = new EmbedBuilder()
            .setTitle("📝 Ticket Request Custom Dibuka")
            .setDescription(
                `Halo ${interaction.user}, silakan isi form request custom kamu.\n\n` +
                "Setelah form dikirim, admin akan mengecek detail request, lalu harga dan deadline akan dinegosiasikan di ticket ini."
            )
            .setColor(0x2b2d31)
            .setFooter({
                text: `Ticket ID: ${ticketResult.lastInsertRowid} • LuciVoid Studio`,
            });

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("cart_request_custom")
                .setLabel("Isi Request Custom")
                .setEmoji("📝")
                .setStyle(ButtonStyle.Primary),

            new ButtonBuilder()
                .setCustomId("custom_invoice_create")
                .setLabel("Buat Invoice Custom")
                .setEmoji("🧾")
                .setStyle(ButtonStyle.Success),

            new ButtonBuilder()
                .setCustomId("close_ticket_cart")
                .setLabel("Close Ticket")
                .setEmoji("🔒")
                .setStyle(ButtonStyle.Danger)
        );

        await ticketChannel.send({
            content: `${interaction.user} ${process.env.ADMIN_ROLE_ID ? `<@&${process.env.ADMIN_ROLE_ID}>` : ""
                }`,
            embeds: [embed],
            components: [row],
        });

        const ticketLogChannel = interaction.guild.channels.cache.get(
            process.env.TICKET_LOG_CHANNEL_ID
        );

        if (ticketLogChannel) {
            ticketLogChannel.send({
                embeds: [
                    new EmbedBuilder()
                        .setTitle("📝 Ticket Request Custom Dibuka")
                        .addFields(
                            {
                                name: "Customer",
                                value: `${interaction.user}`,
                                inline: true,
                            },
                            {
                                name: "Channel",
                                value: `${ticketChannel}`,
                                inline: true,
                            }
                        )
                        .setColor(0x57f287)
                        .setTimestamp(),
                ],
            });
        }

        return interaction.reply({
            content: `✅ Ticket request custom berhasil dibuat: ${ticketChannel}`,
            ephemeral: true,
        });
    }
    // =======================
    // PUBLIC BUTTON: KONFIRMASI SUDAH BAYAR
    // =======================
    if (interaction.customId.startsWith("payment_confirm_")) {
        const orderId = interaction.customId.replace("payment_confirm_", "");

        const order = db
            .prepare("SELECT * FROM orders WHERE id = ?")
            .get(orderId);

        if (!order) {
            return interaction.reply({
                content: "❌ Data order tidak ditemukan.",
                ephemeral: true,
            });
        }

        if (interaction.user.id !== order.user_id && !isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak bisa konfirmasi pembayaran untuk order ini.",
                ephemeral: true,
            });
        }

        if (order.payment_status === "paid") {
            return interaction.reply({
                content: "✅ Pembayaran order ini sudah dikonfirmasi.",
                ephemeral: true,
            });
        }

        return interaction.reply({
            content:
                "💳 Silakan upload **screenshot bukti transaksi** di ticket ini.\n\n" +
                "Format yang diterima: gambar/screenshot transaksi pembayaran.\n" +
                "Setelah kamu kirim gambar, admin akan mengecek dan approve pembayaran.",
        });
    }

    // =======================
    // PUBLIC BUTTON: ACCEPT RULES
    // =======================
    if (interaction.customId === "accept_rules") {
        if (!process.env.MEMBER_ROLE_ID) {
            return interaction.reply({
                content: "❌ MEMBER_ROLE_ID belum diatur di file .env.",
                ephemeral: true,
            });
        }

        const member = interaction.member;

        if (member.roles.cache.has(process.env.MEMBER_ROLE_ID)) {
            return interaction.reply({
                content: "✅ Kamu sudah menyetujui rules sebelumnya.",
                ephemeral: true,
            });
        }

        await member.roles.add(process.env.MEMBER_ROLE_ID).catch(() => null);

        return interaction.reply({
            content: "✅ Terima kasih! Kamu sudah menyetujui rules dan mendapatkan akses member.",
            ephemeral: true,
        });
    }

    // =======================
    // ADMIN BUTTON: APPROVE PAYMENT
    // =======================
    if (interaction.customId.startsWith("payment_approve_")) {
        if (!isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak punya akses untuk approve pembayaran.",
                ephemeral: true,
            });
        }

        const parts = interaction.customId.split("_");
        const orderId = parts[2];
        const paymentId = parts[3];

        const order = db
            .prepare("SELECT * FROM orders WHERE id = ?")
            .get(orderId);

        const payment = db
            .prepare("SELECT * FROM payments WHERE id = ?")
            .get(paymentId);

        if (!order || !payment) {
            return interaction.reply({
                content: "❌ Data order/payment tidak ditemukan.",
                ephemeral: true,
            });
        }

        db.prepare(`
      UPDATE orders
      SET payment_status = ?, status = ?
      WHERE id = ?
    `).run("paid", "paid", orderId);

        db.prepare(`
      UPDATE invoices
      SET status = ?
      WHERE order_id = ?
    `).run("paid", orderId);

        db.prepare(`
      UPDATE payments
      SET status = ?
      WHERE id = ?
    `).run("approved", paymentId);

        const member = await interaction.guild.members
            .fetch(order.user_id)
            .catch(() => null);

        if (member) {
            if (process.env.WAITING_PAYMENT_ROLE_ID) {
                await member.roles
                    .remove(process.env.WAITING_PAYMENT_ROLE_ID)
                    .catch(() => { });
            }

            if (process.env.CUSTOMER_ROLE_ID) {
                await member.roles.add(process.env.CUSTOMER_ROLE_ID).catch(() => { });
            }

            const cartItems = db
                .prepare(
                    "SELECT * FROM cart_items WHERE ticket_channel_id = ? AND status = 'checked_out'"
                )
                .all(order.ticket_channel_id);

            const productIds = cartItems
                .filter((item) => item.item_type === "product" && item.product_id)
                .map((item) => item.product_id);

            const uniqueProductIds = [...new Set(productIds)];

            for (const productId of uniqueProductIds) {
                const product = db
                    .prepare("SELECT * FROM products WHERE id = ?")
                    .get(productId);

                if (product && product.access_role_id) {
                    await member.roles.add(product.access_role_id).catch(() => { });
                }
            }
        }

        const ticketChannel = interaction.guild.channels.cache.get(
            order.ticket_channel_id
        );

        const accessProducts = db
            .prepare(
                `
    SELECT p.name, p.access_channel_id
    FROM cart_items c
    JOIN products p ON c.product_id = p.id
    WHERE c.ticket_channel_id = ?
      AND c.status = 'checked_out'
      AND c.item_type = 'product'
  `
            )
            .all(order.ticket_channel_id);

        const accessText =
            order.order_mode === "custom_order"
                ? "Order custom akan diproses oleh admin di ticket ini sesuai kesepakatan."
                : accessProducts.length > 0
                    ? accessProducts
                        .map((product) => {
                            if (product.access_channel_id) {
                                return `• **${product.name}** → <#${product.access_channel_id}>`;
                            }

                            return `• **${product.name}** → Channel akses belum diset admin`;
                        })
                        .join("\n")
                    : "Channel akses produk belum tersedia.";

        if (ticketChannel) {
            const testimonialButton = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`give_testimonial_${orderId}`)
                    .setLabel("Beri Testimoni")
                    .setEmoji("⭐")
                    .setStyle(ButtonStyle.Success)
            );

            await ticketChannel.send({
                embeds: [
                    new EmbedBuilder()
                        .setTitle("✅ Pembayaran Diterima")
                        .setDescription(
                            order.order_mode === "custom_order"
                                ? "Pembayaran custom order kamu sudah dikonfirmasi oleh admin.\n\nOrder akan masuk ke tahap pengerjaan sesuai kesepakatan di ticket ini."
                                : "Pembayaran kamu sudah dikonfirmasi oleh admin.\n\nAkses produk sudah diberikan jika produk memiliki role akses." +
                                "Setelah mencoba produk, kamu bisa memberikan testimoni melalui tombol di bawah."
                        )
                        .addFields(
                            {
                                name: "Order ID",
                                value: `#${orderId}`,
                                inline: true,
                            },
                            {
                                name: "Status",
                                value: "PAID",
                                inline: true,
                            },
                            {
                                name: "Channel Produk",
                                value: accessText,
                                inline: false,
                            }
                        )
                        .setColor(0x57f287)
                        .setTimestamp(),
                ],
                components: [testimonialButton],
            });
        }

        return interaction.reply({
            content: `✅ Pembayaran untuk Order #${orderId} berhasil di-approve.`,
            ephemeral: true,
        });
    }

    // =======================
    // ADMIN BUTTON: REJECT PAYMENT
    // =======================
    if (interaction.customId.startsWith("payment_reject_")) {
        if (!isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak punya akses untuk reject pembayaran.",
                ephemeral: true,
            });
        }

        const parts = interaction.customId.split("_");
        const orderId = parts[2];
        const paymentId = parts[3];

        const order = db
            .prepare("SELECT * FROM orders WHERE id = ?")
            .get(orderId);

        const payment = db
            .prepare("SELECT * FROM payments WHERE id = ?")
            .get(paymentId);

        if (!order || !payment) {
            return interaction.reply({
                content: "❌ Data order/payment tidak ditemukan.",
                ephemeral: true,
            });
        }

        db.prepare(`
      UPDATE payments
      SET status = ?
      WHERE id = ?
    `).run("rejected", paymentId);

        const ticketChannel = interaction.guild.channels.cache.get(
            order.ticket_channel_id
        );

        if (ticketChannel) {
            await ticketChannel.send({
                embeds: [
                    new EmbedBuilder()
                        .setTitle("❌ Bukti Pembayaran Ditolak")
                        .setDescription(
                            "Bukti pembayaran kamu belum bisa diterima.\n\n" +
                            "Silakan upload ulang screenshot transaksi yang lebih jelas atau sesuai nominal pembayaran."
                        )
                        .addFields(
                            {
                                name: "Order ID",
                                value: `#${orderId}`,
                                inline: true,
                            },
                            {
                                name: "Status",
                                value: "REJECTED",
                                inline: true,
                            }
                        )
                        .setColor(0xed4245)
                        .setTimestamp(),
                ],
            });
        }

        return interaction.reply({
            content: `❌ Bukti pembayaran Order #${orderId} ditolak.`,
            ephemeral: true,
        });
    }
    // =======================
    // PUBLIC BUTTON: CLOSE TICKET
    // =======================
    if (interaction.customId === "close_ticket_cart") {
        const ticket = db
            .prepare("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'")
            .get(interaction.channel.id);

        if (!ticket) {
            return interaction.reply({
                content: "❌ Ticket tidak ditemukan atau sudah ditutup.",
                ephemeral: true,
            });
        }

        if (interaction.user.id !== ticket.user_id && !isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak bisa menutup ticket ini.",
                ephemeral: true,
            });
        }

        db.prepare(`
      UPDATE tickets
      SET status = 'closed'
      WHERE id = ?
    `).run(ticket.id);

        db.prepare(`
      UPDATE cart_items
      SET status = 'cancelled'
      WHERE ticket_channel_id = ? AND status = 'cart'
    `).run(interaction.channel.id);

        const order = db
            .prepare("SELECT * FROM orders WHERE ticket_channel_id = ? ORDER BY id DESC LIMIT 1")
            .get(interaction.channel.id);

        if (order && order.payment_status !== "paid") {
            db.prepare(`
        UPDATE orders
        SET status = 'cancelled'
        WHERE id = ?
      `).run(order.id);

            db.prepare(`
        UPDATE invoices
        SET status = 'cancelled'
        WHERE order_id = ?
      `).run(order.id);
        }

        const ticketLogChannel = interaction.guild.channels.cache.get(
            process.env.TICKET_LOG_CHANNEL_ID
        );

        if (ticketLogChannel) {
            ticketLogChannel.send({
                embeds: [
                    new EmbedBuilder()
                        .setTitle("🔒 Ticket Ditutup")
                        .addFields(
                            {
                                name: "User",
                                value: `<@${ticket.user_id}>`,
                                inline: true,
                            },
                            {
                                name: "Ditutup Oleh",
                                value: `${interaction.user}`,
                                inline: true,
                            },
                            {
                                name: "Channel",
                                value: interaction.channel.name,
                                inline: true,
                            }
                        )
                        .setColor(0xed4245)
                        .setTimestamp(),
                ],
            });
        }

        await interaction.reply({
            content: "🔒 Ticket akan ditutup dan channel ini akan dihapus dalam 5 detik.",
        });

        setTimeout(async () => {
            await interaction.channel.delete().catch(() => { });
        }, 5000);

        return;
    }
    // =======================
    // PUBLIC BUTTON: GET STARTED
    // =======================
    if (interaction.customId === "started_catalog") {
        return interaction.reply({
            content:
                `🛒 Untuk melihat produk yang tersedia, silakan buka channel <#${process.env.CATALOG_CHANNEL_ID}>.\n\n` +
                "Di sana kamu bisa klik tombol **Order Sekarang** pada produk yang kamu inginkan.",
            ephemeral: true,
        });
    }

    if (interaction.customId === "started_custom") {
        return interaction.reply({
            content:
                `📝 Untuk request custom system/map Roblox, silakan buka channel <#${process.env.OPEN_TICKET_CHANNEL_ID}>.\n\n` +
                "Klik tombol **Request Custom Order** lalu isi detail request kamu.",
            ephemeral: true,
        });
    }

    if (interaction.customId === "started_question") {
        return interaction.reply({
            content:
                `💬 Kalau ingin bertanya sebelum order, kamu bisa buka channel <#${process.env.OPEN_TICKET_CHANNEL_ID}> dan jelaskan kebutuhan kamu.\n\n` +
                "Staff akan membantu menjawab pertanyaan kamu melalui ticket.",
            ephemeral: true,
        });
    }
    // =======================
    // PUBLIC BUTTON: HAPUS ITEM KERANJANG
    // =======================
    if (interaction.customId === "cart_remove_item") {
        const ticket = db
            .prepare("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'")
            .get(interaction.channel.id);

        if (!ticket) {
            return interaction.reply({
                content: "❌ Hapus item hanya bisa dilakukan di dalam ticket order.",
                ephemeral: true,
            });
        }

        if (interaction.user.id !== ticket.user_id && !isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak bisa menghapus item di ticket ini.",
                ephemeral: true,
            });
        }

        const cartItems = db
            .prepare(
                "SELECT * FROM cart_items WHERE ticket_channel_id = ? AND status = 'cart'"
            )
            .all(interaction.channel.id);

        if (cartItems.length === 0) {
            return interaction.reply({
                content: "📭 Keranjang masih kosong.",
                ephemeral: true,
            });
        }

        const modal = new ModalBuilder()
            .setCustomId(`modal_cart_remove_${ticket.id}`)
            .setTitle("Hapus Item Keranjang");

        const itemIdInput = new TextInputBuilder()
            .setCustomId("remove_cart_item_id")
            .setLabel("ID Item yang Mau Dihapus")
            .setPlaceholder("Contoh: 3")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        modal.addComponents(
            new ActionRowBuilder().addComponents(itemIdInput)
        );

        return interaction.showModal(modal);
    }
    // =======================
    // PUBLIC BUTTON: GIVE TESTIMONIAL
    // =======================
    if (interaction.customId.startsWith("give_testimonial_")) {
        const orderId = interaction.customId.replace("give_testimonial_", "");

        const order = db
            .prepare("SELECT * FROM orders WHERE id = ?")
            .get(orderId);

        if (!order) {
            return interaction.reply({
                content: "❌ Data order tidak ditemukan.",
                ephemeral: true,
            });
        }

        if (interaction.user.id !== order.user_id) {
            return interaction.reply({
                content: "❌ Kamu tidak bisa memberi testimoni untuk order ini.",
                ephemeral: true,
            });
        }

        if (order.payment_status !== "paid") {
            return interaction.reply({
                content: "❌ Testimoni hanya bisa diberikan setelah pembayaran approved.",
                ephemeral: true,
            });
        }

        const existingTestimonial = db
            .prepare("SELECT * FROM testimonials WHERE user_id = ? AND product_name = ?")
            .get(interaction.user.id, order.product_name);

        if (existingTestimonial) {
            return interaction.reply({
                content: "✅ Kamu sudah pernah memberikan testimoni untuk order/produk ini.",
                ephemeral: true,
            });
        }

        const modal = new ModalBuilder()
            .setCustomId(`modal_testimonial_${orderId}`)
            .setTitle("Beri Testimoni");

        const ratingInput = new TextInputBuilder()
            .setCustomId("testimonial_rating")
            .setLabel("Rating 1-5")
            .setPlaceholder("Contoh: 5")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const reviewInput = new TextInputBuilder()
            .setCustomId("testimonial_review")
            .setLabel("Review / Testimoni")
            .setPlaceholder("Tulis pengalaman kamu setelah membeli produk")
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true);

        modal.addComponents(
            new ActionRowBuilder().addComponents(ratingInput),
            new ActionRowBuilder().addComponents(reviewInput)
        );

        return interaction.showModal(modal);
    }
    // =======================
    // ADMIN BUTTON: BUAT INVOICE CUSTOM
    // =======================
    if (interaction.customId === "custom_invoice_create") {
        if (!isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Hanya admin/staff yang bisa membuat invoice custom.",
                ephemeral: true,
            });
        }

        const ticket = db
            .prepare("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'")
            .get(interaction.channel.id);

        if (!ticket) {
            return interaction.reply({
                content: "❌ Invoice custom hanya bisa dibuat di dalam ticket yang masih terbuka.",
                ephemeral: true,
            });
        }

        const modal = new ModalBuilder()
            .setCustomId(`modal_custom_invoice_${ticket.id}`)
            .setTitle("Buat Invoice Custom");

        const requestNameInput = new TextInputBuilder()
            .setCustomId("custom_invoice_name")
            .setLabel("Nama Request Custom")
            .setPlaceholder("Contoh: Sistem Shop Roblox")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const amountInput = new TextInputBuilder()
            .setCustomId("custom_invoice_amount")
            .setLabel("Nominal Tagihan")
            .setPlaceholder("Contoh: 200000")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const paymentTypeInput = new TextInputBuilder()
            .setCustomId("custom_invoice_type")
            .setLabel("Jenis Pembayaran")
            .setPlaceholder("Contoh: DP 50% / Full Payment / Pelunasan")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const deadlineInput = new TextInputBuilder()
            .setCustomId("custom_invoice_deadline")
            .setLabel("Deadline Pengerjaan")
            .setPlaceholder("Contoh: 7 hari setelah pembayaran")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const noteInput = new TextInputBuilder()
            .setCustomId("custom_invoice_note")
            .setLabel("Catatan Deal")
            .setPlaceholder("Contoh: Revisi 2x minor, fitur sesuai brief ticket")
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true);

        modal.addComponents(
            new ActionRowBuilder().addComponents(requestNameInput),
            new ActionRowBuilder().addComponents(amountInput),
            new ActionRowBuilder().addComponents(paymentTypeInput),
            new ActionRowBuilder().addComponents(deadlineInput),
            new ActionRowBuilder().addComponents(noteInput)
        );

        return interaction.showModal(modal);
    }

    // =======================
    // ADMIN BUTTON PROTECTION
    // =======================
    const adminButtonIds = [
        "admin_products",
        "product_add",
        "product_list",
        "product_publish",
        "product_set_access",
        "product_edit",
        "product_delete",
    ];

    const isProductPageButton = interaction.customId.startsWith("product_page_");

    if (
        (adminButtonIds.includes(interaction.customId) || isProductPageButton) &&
        !isAdmin(interaction.member)
    ) {
        return interaction.reply({
            content: "❌ Kamu tidak punya akses ke tombol admin ini.",
            ephemeral: true,
        });
    }

    // =======================
    // ADMIN: PRODUCT MENU
    // =======================
    if (interaction.customId === "admin_products") {
        const embed = new EmbedBuilder()
            .setTitle("📦 Kelola Produk")
            .setDescription(
                "Pilih aksi yang ingin dilakukan untuk produk katalog LuciVoid Store."
            )
            .addFields(
                {
                    name: "➕ Tambah Produk",
                    value: "Menambahkan produk sistem/map Roblox baru.",
                    inline: false,
                },
                {
                    name: "📋 Lihat Produk",
                    value: "Melihat daftar produk yang sudah tersimpan.",
                    inline: false,
                },
                {
                    name: "📢 Publish Katalog",
                    value: "Mengirim produk ke channel catalog.",
                    inline: false,
                }
            )
            .setColor(0x2b2d31);

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("product_add")
                .setLabel("Tambah Produk")
                .setEmoji("➕")
                .setStyle(ButtonStyle.Success),

            new ButtonBuilder()
                .setCustomId("product_list")
                .setLabel("Lihat Produk")
                .setEmoji("📋")
                .setStyle(ButtonStyle.Primary),

            new ButtonBuilder()
                .setCustomId("product_publish")
                .setLabel("Publish Katalog")
                .setEmoji("📢")
                .setStyle(ButtonStyle.Secondary),

            new ButtonBuilder()
                .setCustomId("product_set_access")
                .setLabel("Set Access")
                .setEmoji("🔐")
                .setStyle(ButtonStyle.Secondary),

            new ButtonBuilder()
                .setCustomId("product_edit")
                .setLabel("Edit Produk")
                .setEmoji("✏️")
                .setStyle(ButtonStyle.Primary)
        );

        const row2 = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId("product_delete")
                .setLabel("Hapus Produk")
                .setEmoji("🗑️")
                .setStyle(ButtonStyle.Danger)
        );

        return interaction.reply({
            embeds: [embed],
            components: [row, row2],
            ephemeral: true,
        });
    }

    if (interaction.customId === "product_add") {
        const selectMenu = new StringSelectMenuBuilder()
            .setCustomId("select_product_category")
            .setPlaceholder("Pilih kategori produk")
            .addOptions(
                new StringSelectMenuOptionBuilder()
                    .setLabel("System Roblox")
                    .setDescription("Produk berupa sistem/script Roblox")
                    .setValue("System Roblox")
                    .setEmoji("⚙️"),

                new StringSelectMenuOptionBuilder()
                    .setLabel("Map Roblox")
                    .setDescription("Produk berupa map Roblox")
                    .setValue("Map Roblox")
                    .setEmoji("🗺️"),

                new StringSelectMenuOptionBuilder()
                    .setLabel("Aset Roblox")
                    .setDescription("Produk berupa asset/model Roblox")
                    .setValue("Aset Roblox")
                    .setEmoji("📦"),

                new StringSelectMenuOptionBuilder()
                    .setLabel("Free")
                    .setDescription("Produk gratis")
                    .setValue("Free")
                    .setEmoji("🎁"),

                new StringSelectMenuOptionBuilder()
                    .setLabel("Another")
                    .setDescription("Kategori lainnya")
                    .setValue("Another")
                    .setEmoji("📁")
            );

        const row = new ActionRowBuilder().addComponents(selectMenu);

        return interaction.reply({
            content: "📦 Pilih kategori produk terlebih dahulu:",
            components: [row],
            ephemeral: true,
        });
    }
    if (interaction.customId === "product_set_access") {
        const modal = new ModalBuilder()
            .setCustomId("modal_product_set_access")
            .setTitle("Set Akses Produk");

        const productIdInput = new TextInputBuilder()
            .setCustomId("access_product_id")
            .setLabel("ID Produk")
            .setPlaceholder("Contoh: 1")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const roleIdInput = new TextInputBuilder()
            .setCustomId("access_role_id")
            .setLabel("Role ID Akses Produk")
            .setPlaceholder("Paste Role ID Buyer Produk")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const channelIdInput = new TextInputBuilder()
            .setCustomId("access_channel_id")
            .setLabel("Channel ID Produk")
            .setPlaceholder("Paste Channel ID Produk")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        modal.addComponents(
            new ActionRowBuilder().addComponents(productIdInput),
            new ActionRowBuilder().addComponents(roleIdInput),
            new ActionRowBuilder().addComponents(channelIdInput)
        );

        return interaction.showModal(modal);
    }

    // =======================
    // ADMIN BUTTON: EDIT PRODUK
    // =======================
    if (interaction.customId === "product_edit") {
        const modal = new ModalBuilder()
            .setCustomId("modal_product_edit")
            .setTitle("Edit Produk");

        const productIdInput = new TextInputBuilder()
            .setCustomId("edit_product_id")
            .setLabel("ID Produk")
            .setPlaceholder("Contoh: 1")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const nameInput = new TextInputBuilder()
            .setCustomId("edit_product_name")
            .setLabel("Nama Produk Baru")
            .setPlaceholder("Kosongkan pakai tanda - jika tidak diubah")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const priceInput = new TextInputBuilder()
            .setCustomId("edit_product_price")
            .setLabel("Harga Baru")
            .setPlaceholder("Contoh: 50000 atau - jika tidak diubah")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const imageInput = new TextInputBuilder()
            .setCustomId("edit_product_image")
            .setLabel("URL Foto Baru")
            .setPlaceholder("Paste URL gambar atau - jika tidak diubah")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const descriptionInput = new TextInputBuilder()
            .setCustomId("edit_product_description")
            .setLabel("Deskripsi Baru")
            .setPlaceholder("Tulis deskripsi baru atau - jika tidak diubah")
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true);

        modal.addComponents(
            new ActionRowBuilder().addComponents(productIdInput),
            new ActionRowBuilder().addComponents(nameInput),
            new ActionRowBuilder().addComponents(priceInput),
            new ActionRowBuilder().addComponents(imageInput),
            new ActionRowBuilder().addComponents(descriptionInput)
        );

        return interaction.showModal(modal);
    }

    // =======================
    // ADMIN BUTTON: HAPUS PRODUK
    // =======================
    if (interaction.customId === "product_delete") {
        const modal = new ModalBuilder()
            .setCustomId("modal_product_delete")
            .setTitle("Hapus Produk");

        const productIdInput = new TextInputBuilder()
            .setCustomId("delete_product_id")
            .setLabel("ID Produk yang Mau Dihapus")
            .setPlaceholder("Contoh: 1")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const confirmInput = new TextInputBuilder()
            .setCustomId("delete_product_confirm")
            .setLabel("Ketik HAPUS untuk konfirmasi")
            .setPlaceholder("HAPUS")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        modal.addComponents(
            new ActionRowBuilder().addComponents(productIdInput),
            new ActionRowBuilder().addComponents(confirmInput)
        );

        return interaction.showModal(modal);
    }

    if (interaction.customId === "product_list") {
        const page = 1;
        const limit = 10;
        const offset = (page - 1) * limit;

        const totalProducts = db
            .prepare("SELECT COUNT(*) as total FROM products")
            .get().total;

        const products = db
            .prepare("SELECT * FROM products ORDER BY id DESC LIMIT ? OFFSET ?")
            .all(limit, offset);

        if (products.length === 0) {
            return interaction.reply({
                content: "📭 Belum ada produk yang tersimpan.",
                ephemeral: true,
            });
        }

        const totalPages = Math.ceil(totalProducts / limit);

        const productText = products
            .map((product) => {
                return (
                    `**#${product.id} — ${product.name}**\n` +
                    `Kategori: ${product.category}\n` +
                    `Harga: ${Number(product.price) === 0
                        ? "Free"
                        : `Rp${Number(product.price).toLocaleString("id-ID")}`
                    }\n` +
                    `Status: ${product.status} \n`
                );
            })
            .join("\n");

        const embed = new EmbedBuilder()
            .setTitle("📋 Daftar Produk")
            .setDescription(productText)
            .setColor(0x2b2d31)
            .setFooter({
                text: `Halaman ${page}/${totalPages} • Total produk: ${totalProducts}`,
            });

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`product_page_${page - 1}`)
                .setLabel("Previous")
                .setEmoji("⬅️")
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(page <= 1),

            new ButtonBuilder()
                .setCustomId(`product_page_${page + 1}`)
                .setLabel("Next")
                .setEmoji("➡️")
                .setStyle(ButtonStyle.Primary)
                .setDisabled(page >= totalPages)
        );

        return interaction.reply({
            embeds: [embed],
            components: [row],
            ephemeral: true,
        });
    }

    if (interaction.customId.startsWith("product_page_")) {
        const page = parseInt(interaction.customId.replace("product_page_", ""), 10);
        const limit = 10;
        const offset = (page - 1) * limit;

        const totalProducts = db
            .prepare("SELECT COUNT(*) as total FROM products")
            .get().total;

        const totalPages = Math.ceil(totalProducts / limit);

        if (page < 1 || page > totalPages) {
            return interaction.reply({
                content: "❌ Halaman produk tidak tersedia.",
                ephemeral: true,
            });
        }

        const products = db
            .prepare("SELECT * FROM products ORDER BY id DESC LIMIT ? OFFSET ?")
            .all(limit, offset);

        const productText = products
            .map((product) => {
                return (
                    `**#${product.id} — ${product.name}**\n` +
                    `Kategori: ${product.category}\n` +
                    `Harga: Rp${product.price.toLocaleString("id-ID")}\n` +
                    `Status: ${product.status}\n`
                );
            })
            .join("\n");

        const embed = new EmbedBuilder()
            .setTitle("📋 Daftar Produk")
            .setDescription(productText)
            .setColor(0x2b2d31)
            .setFooter({
                text: `Halaman ${page}/${totalPages} • Total produk: ${totalProducts}`,
            });

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`product_page_${page - 1}`)
                .setLabel("Previous")
                .setEmoji("⬅️")
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(page <= 1),

            new ButtonBuilder()
                .setCustomId(`product_page_${page + 1}`)
                .setLabel("Next")
                .setEmoji("➡️")
                .setStyle(ButtonStyle.Primary)
                .setDisabled(page >= totalPages)
        );

        return interaction.update({
            embeds: [embed],
            components: [row],
        });
    }

    if (interaction.customId === "product_publish") {
        const catalogChannel = interaction.guild.channels.cache.get(
            process.env.CATALOG_CHANNEL_ID
        );

        if (!catalogChannel) {
            return interaction.reply({
                content:
                    "❌ Channel catalog tidak ditemukan. Cek CATALOG_CHANNEL_ID di file .env.",
                ephemeral: true,
            });
        }

        const products = db
            .prepare("SELECT * FROM products ORDER BY id DESC LIMIT 10")
            .all();

        if (products.length === 0) {
            return interaction.reply({
                content: "📭 Belum ada produk untuk dipublish.",
                ephemeral: true,
            });
        }

        await interaction.reply({
            content: "⏳ Sedang publish produk ke channel catalog...",
            ephemeral: true,
        });

        for (const product of products) {
            const embed = new EmbedBuilder()
                .setTitle(`📦 ${product.name}`)
                .setDescription(product.description)
                .addFields(
                    {
                        name: "Kategori",
                        value: product.category,
                        inline: true,
                    },
                    {
                        name: "Harga",
                        value:
                            Number(product.price) === 0
                                ? "Free"
                                : `Rp${Number(product.price).toLocaleString("id-ID")}`,
                        inline: true,
                    },
                    {
                        name: "Status",
                        value: product.status || "ready",
                        inline: true,
                    }
                )
                .setColor(0x2b2d31)
                .setFooter({
                    text: `Product ID: ${product.id} • LuciVoid Store`,
                });

            if (product.image_url && isValidUrl(product.image_url)) {
                embed.setImage(product.image_url);
            }
            const row = new ActionRowBuilder();

            row.addComponents(
                new ButtonBuilder()
                    .setCustomId(`order_product_${product.id}`)
                    .setLabel("Order Sekarang")
                    .setEmoji("🛒")
                    .setStyle(ButtonStyle.Success)
            );

            if (product.video_url) {
                row.addComponents(
                    new ButtonBuilder()
                        .setLabel("Preview Video")
                        .setEmoji("🎬")
                        .setStyle(ButtonStyle.Link)
                        .setURL(product.video_url)
                );
            }

            await catalogChannel.send({
                embeds: [embed],
                components: [row],
            });
        }

        const productLogChannel = interaction.guild.channels.cache.get(
            process.env.PRODUCT_LOG_CHANNEL_ID
        );

        if (productLogChannel) {
            productLogChannel.send({
                embeds: [
                    new EmbedBuilder()
                        .setTitle("📢 Katalog Dipublish")
                        .setDescription(
                            `${products.length} produk berhasil dikirim ke channel catalog.`
                        )
                        .addFields({
                            name: "Admin",
                            value: `${interaction.user}`,
                            inline: true,
                        })
                        .setColor(0x2b2d31)
                        .setTimestamp(),
                ],
            });
        }

        return interaction.followUp({
            content: `✅ ${products.length} produk berhasil dipublish ke ${catalogChannel}.`,
            ephemeral: true,
        });
    }
});

// =======================
// DROPDOWN HANDLER
// =======================
client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isStringSelectMenu()) return;

    // =======================
    // PUBLIC SELECT MENU: MEMBER ROLE SELECTION
    // =======================
    if (interaction.customId === "select_member_roles") {
        const roleMap = {
            roblox_creator: process.env.ROLES_ROBLOX_CREATOR_ID,
            developer: process.env.ROLES_DEVELOPER_ID,
            product_updates: process.env.ROLES_PRODUCT_UPDATES_ID,
            new_releases: process.env.ROLES_NEW_RELEASES_ID,
            custom_order: process.env.ROLES_CUSTOM_ORDER_ID,
        };

        const selectedRoles = interaction.values;
        const member = interaction.member;

        const addedRoles = [];

        for (const selected of selectedRoles) {
            const roleId = roleMap[selected];

            if (!roleId) continue;

            if (!member.roles.cache.has(roleId)) {
                await member.roles.add(roleId).catch(() => null);
                addedRoles.push(`<@&${roleId}>`);
            }
        }

        if (addedRoles.length === 0) {
            return interaction.reply({
                content: "✅ Role yang kamu pilih sudah ada di akun kamu.",
                ephemeral: true,
            });
        }

        return interaction.reply({
            content: `✅ Role berhasil ditambahkan:\n${addedRoles.join("\n")}`,
            ephemeral: true,
        });
    }

    // =======================
    // ADMIN SELECT MENU PROTECTION
    // =======================
    if (!isAdmin(interaction.member)) {
        return interaction.reply({
            content: "❌ Kamu tidak punya akses untuk menggunakan menu ini.",
            ephemeral: true,
        });
    }

    // =======================
    // ADMIN SELECT MENU: PILIH KATEGORI PRODUK
    // =======================
    if (interaction.customId === "select_product_category") {
        const selectedCategory = interaction.values[0];

        const modal = new ModalBuilder()
            .setCustomId(`modal_add_product_${selectedCategory}`)
            .setTitle("Tambah Produk Baru");

        const nameInput = new TextInputBuilder()
            .setCustomId("product_name")
            .setLabel("Nama Produk")
            .setPlaceholder("Contoh: Tycoon System")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const priceInput = new TextInputBuilder()
            .setCustomId("product_price")
            .setLabel("Harga Produk")
            .setPlaceholder("Contoh: 150000")
            .setStyle(TextInputStyle.Short)
            .setRequired(true);

        const descriptionInput = new TextInputBuilder()
            .setCustomId("product_description")
            .setLabel("Deskripsi Produk")
            .setPlaceholder("Jelaskan fitur produk secara singkat")
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true);

        const imageInput = new TextInputBuilder()
            .setCustomId("product_image_url")
            .setLabel("Link Gambar Discord")
            .setPlaceholder("Paste link gambar dari Discord")
            .setStyle(TextInputStyle.Short)
            .setRequired(false);

        const videoInput = new TextInputBuilder()
            .setCustomId("product_video_url")
            .setLabel("Link Video Preview")
            .setPlaceholder("YouTube / TikTok / Discord, boleh kosong")
            .setStyle(TextInputStyle.Short)
            .setRequired(false);

        modal.addComponents(
            new ActionRowBuilder().addComponents(nameInput),
            new ActionRowBuilder().addComponents(priceInput),
            new ActionRowBuilder().addComponents(descriptionInput),
            new ActionRowBuilder().addComponents(imageInput),
            new ActionRowBuilder().addComponents(videoInput)
        );

        return interaction.showModal(modal);
    }
});

// =======================
// MODAL SUBMIT HANDLER
// =======================
client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isModalSubmit()) return;

    // =======================
    // ADMIN MODAL: TAMBAH PRODUK
    // =======================
    if (interaction.customId.startsWith("modal_add_product_")) {
        if (!isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak punya akses untuk menambahkan produk.",
                ephemeral: true,
            });
        }

        const category = interaction.customId.replace("modal_add_product_", "");

        const name = interaction.fields.getTextInputValue("product_name");
        const priceText = interaction.fields.getTextInputValue("product_price");
        const description = interaction.fields.getTextInputValue("product_description");
        const imageUrl =
            interaction.fields.getTextInputValue("product_image_url") || null;
        const videoUrl =
            interaction.fields.getTextInputValue("product_video_url") || null;

        const price = Number(priceText.replace(/\D/g, ""));

        if (Number.isNaN(price) || price < 0) {
            return interaction.reply({
                content: "❌ Harga produk tidak valid. Gunakan angka minimal 0.",
                ephemeral: true,
            });
        }

        if (category !== "Free" && price === 0) {
            return interaction.reply({
                content: "❌ Harga 0 hanya boleh digunakan untuk kategori Free.",
                ephemeral: true,
            });
        }

        const insertProduct = db.prepare(`
            INSERT INTO products (
                name,
                category,
                price,
                description,
                image_url,
                video_url,
                status
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `);

        const result = insertProduct.run(
            name,
            category,
            price,
            description,
            imageUrl,
            videoUrl,
            "ready"
        );

        const priceDisplay =
            price === 0 ? "Free" : `Rp${price.toLocaleString("id-ID")}`;

        const embed = new EmbedBuilder()
            .setTitle("✅ Produk Berhasil Ditambahkan")
            .setDescription("Produk baru sudah disimpan ke database.")
            .addFields(
                {
                    name: "ID Produk",
                    value: `#${result.lastInsertRowid}`,
                    inline: true,
                },
                {
                    name: "Nama",
                    value: name,
                    inline: true,
                },
                {
                    name: "Kategori",
                    value: category,
                    inline: true,
                },
                {
                    name: "Harga",
                    value: priceDisplay,
                    inline: true,
                },
                {
                    name: "Status",
                    value: "Ready",
                    inline: true,
                },
                {
                    name: "Deskripsi",
                    value: description,
                    inline: false,
                }
            )
            .setColor(0x57f287);

        if (imageUrl && isValidUrl(imageUrl)) {
            embed.setImage(imageUrl);
        }

        await interaction.reply({
            embeds: [embed],
            ephemeral: true,
        });

        const productLogChannel = interaction.guild.channels.cache.get(
            process.env.PRODUCT_LOG_CHANNEL_ID
        );

        if (productLogChannel) {
            productLogChannel.send({
                embeds: [
                    new EmbedBuilder()
                        .setTitle("📦 Produk Baru Ditambahkan")
                        .addFields(
                            {
                                name: "Admin",
                                value: `${interaction.user}`,
                                inline: true,
                            },
                            {
                                name: "Produk",
                                value: name,
                                inline: true,
                            },
                            {
                                name: "Harga",
                                value: priceDisplay,
                                inline: true,
                            }
                        )
                        .setColor(0x2b2d31)
                        .setTimestamp(),
                ],
            });
        }

        return;
    }
    // =======================
    // PUBLIC MODAL: CHECKOUT CART PRODUK KATALOG
    // =======================
    if (interaction.customId.startsWith("modal_checkout_cart_")) {
        const ticketId = interaction.customId.replace("modal_checkout_cart_", "");

        const ticket = db
            .prepare("SELECT * FROM tickets WHERE id = ? AND status = 'open'")
            .get(ticketId);

        if (!ticket) {
            return interaction.reply({
                content: "❌ Ticket tidak ditemukan atau sudah ditutup.",
                ephemeral: true,
            });
        }

        if (interaction.user.id !== ticket.user_id && !isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak bisa checkout di ticket ini.",
                ephemeral: true,
            });
        }

        const cartItems = db
            .prepare(
                "SELECT * FROM cart_items WHERE ticket_channel_id = ? AND status = 'cart'"
            )
            .all(ticket.channel_id);

        if (cartItems.length === 0) {
            return interaction.reply({
                content: "📭 Keranjang masih kosong.",
                ephemeral: true,
            });
        }

        const hasCustomRequest = cartItems.some(
            (item) => item.item_type === "custom_request"
        );

        if (hasCustomRequest) {
            return interaction.reply({
                content:
                    "❌ Keranjang berisi request custom. Request custom diproses lewat negosiasi admin, bukan checkout otomatis.",
                ephemeral: true,
            });
        }

        const robloxUsername = interaction.fields.getTextInputValue(
            "checkout_roblox_username"
        );
        const robloxCommunity = interaction.fields.getTextInputValue(
            "checkout_roblox_community"
        );
        const note = interaction.fields.getTextInputValue("checkout_note") || "-";

        const totalAmount = cartItems.reduce((total, item) => {
            return total + (item.price || 0);
        }, 0);

        const productNames = cartItems.map((item) => item.product_name).join(", ");

        const now = new Date();
        const dueDate = new Date(now.getTime() + 24 * 60 * 60 * 1000);

        const pad = (number) => String(number).padStart(2, "0");
        const invoiceCode =
            "INV-" +
            now.getFullYear() +
            pad(now.getMonth() + 1) +
            pad(now.getDate()) +
            "-" +
            Math.floor(1000 + Math.random() * 9000);

        const requestDetail =
            `Roblox Username: ${robloxUsername}\n` +
            `Komunitas Roblox: ${robloxCommunity}\n` +
            `Catatan: ${note}`;

        const orderResult = db
            .prepare(`
        INSERT INTO orders (
          user_id,
          username,
          product_name,
          order_type,
          budget,
          deadline,
          request_detail,
          status,
          ticket_channel_id,
          order_mode,
          payment_due_at,
          payment_status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
            .run(
                interaction.user.id,
                interaction.user.username,
                productNames,
                "catalog_cart",
                totalAmount,
                "1x24 jam",
                requestDetail,
                "waiting_payment",
                ticket.channel_id,
                "ready_product",
                dueDate.toISOString(),
                "unpaid"
            );

        const orderId = orderResult.lastInsertRowid;

        db.prepare(`
      INSERT INTO invoices (
        order_id,
        invoice_code,
        product_name,
        total_amount,
        dp_amount,
        remaining_amount,
        payment_method,
        status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
            orderId,
            invoiceCode,
            productNames,
            totalAmount,
            0,
            totalAmount,
            "Manual Transfer / QRIS",
            "unpaid"
        );

        db.prepare(`
      UPDATE cart_items
      SET status = 'checked_out'
      WHERE ticket_channel_id = ? AND status = 'cart'
    `).run(ticket.channel_id);

        db.prepare(`
      UPDATE tickets
      SET order_id = ?
      WHERE id = ?
    `).run(orderId, ticket.id);

        if (process.env.WAITING_PAYMENT_ROLE_ID) {
            const member = interaction.member;
            await member.roles.add(process.env.WAITING_PAYMENT_ROLE_ID).catch(() => { });
        }

        const itemText = cartItems
            .map((item, index) => {
                return (
                    `**${index + 1}. ${item.product_name}**\n` +
                    `ID Item: #${item.id}\n` +
                    `Kategori: ${item.category}\n` +
                    `Harga: ${Number(item.price) === 0
                        ? "Free"
                        : `Rp${Number(item.price).toLocaleString("id-ID")}`
                    }`
                );
            })
            .join("\n\n");

        const invoiceEmbed = new EmbedBuilder()
            .setTitle("🧾 Invoice Checkout Produk")
            .setDescription(
                "Checkout berhasil dibuat. Silakan lakukan pembayaran sesuai invoice berikut.\n\n" +
                "**Batas pembayaran: 1x24 jam.**\n" +
                "Jika tidak melakukan pembayaran dalam waktu tersebut, order dapat dibatalkan otomatis."
            )
            .addFields(
                {
                    name: "Invoice",
                    value: invoiceCode,
                    inline: true,
                },
                {
                    name: "Order ID",
                    value: `#${orderId}`,
                    inline: true,
                },
                {
                    name: "Customer",
                    value: `${interaction.user}`,
                    inline: true,
                },
                {
                    name: "Username Roblox",
                    value: robloxUsername,
                    inline: true,
                },
                {
                    name: "Komunitas Roblox",
                    value: robloxCommunity,
                    inline: true,
                },
                {
                    name: "Total Pembayaran",
                    value: `Rp${totalAmount.toLocaleString("id-ID")}`,
                    inline: true,
                },
                {
                    name: "Produk",
                    value: itemText,
                    inline: false,
                },
                {
                    name: "Catatan",
                    value: note,
                    inline: false,
                },
                {
                    name: "Metode Pembayaran",
                    value: "Silakan admin isi/konfirmasi metode pembayaran di ticket ini.",
                    inline: false,
                }
            )
            .setColor(0xfee75c)
            .setFooter({
                text: `Jatuh tempo: ${dueDate.toLocaleString("id-ID")}`,
            })
            .setTimestamp();

        const paymentButtons = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`payment_confirm_${orderId}`)
                .setLabel("Saya Sudah Bayar")
                .setEmoji("💳")
                .setStyle(ButtonStyle.Primary),

            new ButtonBuilder()
                .setCustomId(`cancel_order_${orderId}`)
                .setLabel("Cancel Order")
                .setEmoji("❌")
                .setStyle(ButtonStyle.Danger)
        );

        await interaction.reply({
            embeds: [invoiceEmbed],
            components: [paymentButtons],
        });

        const orderLogChannel = interaction.guild.channels.cache.get(
            process.env.ORDER_LOG_CHANNEL_ID
        );

        if (orderLogChannel) {
            orderLogChannel.send({
                embeds: [
                    new EmbedBuilder()
                        .setTitle("✅ Checkout Produk Katalog")
                        .addFields(
                            {
                                name: "Customer",
                                value: `${interaction.user}`,
                                inline: true,
                            },
                            {
                                name: "Order ID",
                                value: `#${orderId}`,
                                inline: true,
                            },
                            {
                                name: "Total",
                                value: `Rp${totalAmount.toLocaleString("id-ID")}`,
                                inline: true,
                            },
                            {
                                name: "Ticket",
                                value: `<#${ticket.channel_id}>`,
                                inline: true,
                            }
                        )
                        .setColor(0x2b2d31)
                        .setTimestamp(),
                ],
            });
        }

        const paymentLogChannel = interaction.guild.channels.cache.get(
            process.env.PAYMENT_LOG_CHANNEL_ID
        );

        if (paymentLogChannel) {
            paymentLogChannel.send({
                embeds: [
                    new EmbedBuilder()
                        .setTitle("🧾 Invoice Baru")
                        .addFields(
                            {
                                name: "Invoice",
                                value: invoiceCode,
                                inline: true,
                            },
                            {
                                name: "Order ID",
                                value: `#${orderId}`,
                                inline: true,
                            },
                            {
                                name: "Status",
                                value: "UNPAID",
                                inline: true,
                            },
                            {
                                name: "Total",
                                value: `Rp${totalAmount.toLocaleString("id-ID")}`,
                                inline: true,
                            }
                        )
                        .setColor(0xfee75c)
                        .setTimestamp(),
                ],
            });
        }

        return;
    }

    // =======================
    // PUBLIC MODAL: REQUEST CUSTOM
    // =======================
    if (interaction.customId.startsWith("modal_request_custom_")) {
        const ticketId = interaction.customId.replace("modal_request_custom_", "");

        const ticket = db
            .prepare("SELECT * FROM tickets WHERE id = ? AND status = 'open'")
            .get(ticketId);

        if (!ticket) {
            return interaction.reply({
                content: "❌ Ticket tidak ditemukan atau sudah ditutup.",
                ephemeral: true,
            });
        }

        if (interaction.user.id !== ticket.user_id && !isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak bisa submit request custom di ticket ini.",
                ephemeral: true,
            });
        }

        const robloxUsername = interaction.fields.getTextInputValue(
            "custom_roblox_username"
        );
        const robloxCommunity = interaction.fields.getTextInputValue(
            "custom_roblox_community"
        );
        const requestName = interaction.fields.getTextInputValue(
            "custom_request_name"
        );
        const description = interaction.fields.getTextInputValue(
            "custom_description"
        );
        const budgetDeadline = interaction.fields.getTextInputValue(
            "custom_budget_deadline"
        );

        const budgetMatch = budgetDeadline.replace(/\./g, "").match(/\d+/);
        const offeredBudget = budgetMatch ? parseInt(budgetMatch[0], 10) : 0;

        db.prepare(`
      INSERT INTO cart_items (
        ticket_channel_id,
        user_id,
        username,
        item_type,
        request_name,
        request_description,
        roblox_username,
        roblox_community,
        offered_budget,
        requested_deadline,
        status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
            ticket.channel_id,
            interaction.user.id,
            interaction.user.username,
            "custom_request",
            requestName,
            description,
            robloxUsername,
            robloxCommunity,
            offeredBudget,
            budgetDeadline,
            "cart"
        );

        const embed = new EmbedBuilder()
            .setTitle("📝 Request Custom Masuk Keranjang")
            .setDescription(
                "Request custom kamu sudah masuk ke keranjang.\n\n" +
                "Harga dan deadline akan dinegosiasikan lebih lanjut dengan admin di ticket ini."
            )
            .addFields(
                {
                    name: "Username Roblox",
                    value: robloxUsername,
                    inline: true,
                },
                {
                    name: "Komunitas Roblox",
                    value: robloxCommunity,
                    inline: true,
                },
                {
                    name: "Nama Request",
                    value: requestName,
                    inline: false,
                },
                {
                    name: "Deskripsi",
                    value: description,
                    inline: false,
                },
                {
                    name: "Budget & Deadline",
                    value: budgetDeadline,
                    inline: false,
                },
                {
                    name: "Status",
                    value: "Menunggu Negosiasi Admin",
                    inline: true,
                }
            )
            .setColor(0x2b2d31)
            .setTimestamp();

        await interaction.reply({
            embeds: [embed],
        });

        const orderLogChannel = interaction.guild.channels.cache.get(
            process.env.ORDER_LOG_CHANNEL_ID
        );

        if (orderLogChannel) {
            orderLogChannel.send({
                embeds: [
                    new EmbedBuilder()
                        .setTitle("📝 Request Custom Baru")
                        .addFields(
                            {
                                name: "Customer",
                                value: `${interaction.user}`,
                                inline: true,
                            },
                            {
                                name: "Request",
                                value: requestName,
                                inline: true,
                            },
                            {
                                name: "Ticket",
                                value: `<#${ticket.channel_id}>`,
                                inline: true,
                            }
                        )
                        .setColor(0x2b2d31)
                        .setTimestamp(),
                ],
            });
        }

        return;
    }
    // =======================
    // ADMIN MODAL: SET ACCESS PRODUK
    // =======================
    if (interaction.customId === "modal_product_set_access") {
        if (!isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak punya akses untuk mengatur akses produk.",
                ephemeral: true,
            });
        }

        const productId = interaction.fields.getTextInputValue("access_product_id");
        const roleId = interaction.fields.getTextInputValue("access_role_id");
        const channelId = interaction.fields.getTextInputValue("access_channel_id");

        const product = db
            .prepare("SELECT * FROM products WHERE id = ?")
            .get(productId);

        if (!product) {
            return interaction.reply({
                content: "❌ Produk tidak ditemukan. Cek lagi ID produk.",
                ephemeral: true,
            });
        }

        db.prepare(`
      UPDATE products
      SET access_role_id = ?, access_channel_id = ?
      WHERE id = ?
    `).run(roleId, channelId, productId);

        return interaction.reply({
            content:
                `✅ Akses produk berhasil diset.\n\n` +
                `Produk: **${product.name}**\n` +
                `Role: <@&${roleId}>\n` +
                `Channel: <#${channelId}>`,
            ephemeral: true,
        });
    }
    // =======================
    // ADMIN MODAL: EDIT PRODUK
    // =======================
    if (interaction.customId === "modal_product_edit") {
        if (!isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak punya akses untuk edit produk.",
                ephemeral: true,
            });
        }

        const productId = interaction.fields.getTextInputValue("edit_product_id");
        const newName = interaction.fields.getTextInputValue("edit_product_name");
        const newPrice = interaction.fields.getTextInputValue("edit_product_price");
        const newImage = interaction.fields.getTextInputValue("edit_product_image");
        const newDescription = interaction.fields.getTextInputValue(
            "edit_product_description"
        );

        const product = db
            .prepare("SELECT * FROM products WHERE id = ?")
            .get(productId);

        if (!product) {
            return interaction.reply({
                content: "❌ Produk tidak ditemukan. Cek lagi ID produk.",
                ephemeral: true,
            });
        }

        const finalName = newName === "-" ? product.name : newName;
        const finalPrice = newPrice === "-" ? product.price : Number(newPrice);
        let finalImage = newImage === "-" ? product.image_url : newImage;

        if (finalImage === "" || finalImage === "-") {
            finalImage = null;
        }

        if (finalImage && !isValidUrl(finalImage)) {
            return interaction.reply({
                content: "❌ Link gambar tidak valid. Gunakan URL gambar yang benar atau isi - jika tidak ingin mengubah.",
                ephemeral: true,
            });
        }
        const finalDescription =
            newDescription === "-" ? product.description : newDescription;

        if (Number.isNaN(finalPrice) || finalPrice < 0) {
            return interaction.reply({
                content: "❌ Harga tidak valid. Gunakan angka, contoh: 50000.",
                ephemeral: true,
            });
        }

        db.prepare(`
      UPDATE products
      SET name = ?,
          price = ?,
          image_url = ?,
          description = ?
      WHERE id = ?
    `).run(
            finalName,
            finalPrice,
            finalImage,
            finalDescription,
            productId
        );

        return interaction.reply({
            content:
                `✅ Produk berhasil diedit.\n\n` +
                `ID: **${productId}**\n` +
                `Nama: **${finalName}**\n` +
                `Harga: **Rp${Number(finalPrice).toLocaleString("id-ID")}**\n\n` +
                `Kalau produk sudah pernah dipublish di catalog, silakan klik **Publish Katalog** ulang agar tampilan catalog terbaru muncul.`,
            ephemeral: true,
        });
    }
    // =======================
    // ADMIN MODAL: HAPUS PRODUK
    // =======================
    if (interaction.customId === "modal_product_delete") {
        if (!isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak punya akses untuk hapus produk.",
                ephemeral: true,
            });
        }

        const productId = interaction.fields.getTextInputValue("delete_product_id");
        const confirmText = interaction.fields.getTextInputValue(
            "delete_product_confirm"
        );

        if (confirmText !== "HAPUS") {
            return interaction.reply({
                content: "❌ Konfirmasi salah. Untuk menghapus produk, ketik **HAPUS**.",
                ephemeral: true,
            });
        }

        const product = db
            .prepare("SELECT * FROM products WHERE id = ?")
            .get(productId);

        if (!product) {
            return interaction.reply({
                content: "❌ Produk tidak ditemukan. Cek lagi ID produk.",
                ephemeral: true,
            });
        }

        db.prepare("DELETE FROM products WHERE id = ?").run(productId);

        const productLogChannel = interaction.guild.channels.cache.get(
            process.env.PRODUCT_LOG_CHANNEL_ID
        );

        if (productLogChannel) {
            await productLogChannel.send({
                embeds: [
                    new EmbedBuilder()
                        .setTitle("🗑️ Produk Dihapus")
                        .addFields(
                            {
                                name: "ID Produk",
                                value: `#${product.id}`,
                                inline: true,
                            },
                            {
                                name: "Nama Produk",
                                value: product.name,
                                inline: true,
                            },
                            {
                                name: "Harga",
                                value: `Rp${Number(product.price).toLocaleString("id-ID")}`,
                                inline: true,
                            },
                            {
                                name: "Dihapus Oleh",
                                value: `${interaction.user}`,
                                inline: false,
                            }
                        )
                        .setColor(0xed4245)
                        .setTimestamp(),
                ],
            });
        }

        return interaction.reply({
            content:
                `✅ Produk berhasil dihapus.\n\n` +
                `ID: **${product.id}**\n` +
                `Nama: **${product.name}**\n\n` +
                `Silakan klik **Publish Katalog** ulang agar catalog terbaru tidak menampilkan produk yang sudah dihapus.`,
            ephemeral: true,
        });
    }
    // =======================
    // PUBLIC MODAL: HAPUS ITEM KERANJANG
    // =======================
    if (interaction.customId.startsWith("modal_cart_remove_")) {
        const ticketId = interaction.customId.replace("modal_cart_remove_", "");

        const ticket = db
            .prepare("SELECT * FROM tickets WHERE id = ? AND status = 'open'")
            .get(ticketId);

        if (!ticket) {
            return interaction.reply({
                content: "❌ Ticket tidak ditemukan atau sudah ditutup.",
                ephemeral: true,
            });
        }

        if (interaction.user.id !== ticket.user_id && !isAdmin(interaction.member)) {
            return interaction.reply({
                content: "❌ Kamu tidak bisa menghapus item di ticket ini.",
                ephemeral: true,
            });
        }

        const itemId = interaction.fields.getTextInputValue("remove_cart_item_id");

        const cartItem = db
            .prepare(
                "SELECT * FROM cart_items WHERE id = ? AND ticket_channel_id = ? AND status = 'cart'"
            )
            .get(itemId, ticket.channel_id);

        if (!cartItem) {
            return interaction.reply({
                content: "❌ Item tidak ditemukan di keranjang. Cek lagi ID Item.",
                ephemeral: true,
            });
        }

        db.prepare(`
            UPDATE cart_items
            SET status = 'removed'
            WHERE id = ?
        `).run(itemId);

        const remainingItems = db
            .prepare(
                "SELECT * FROM cart_items WHERE ticket_channel_id = ? AND status = 'cart'"
            )
            .all(ticket.channel_id);

        const totalPrice = remainingItems.reduce((total, item) => {
            return total + Number(item.price || item.offered_budget || 0);
        }, 0);

        const cartText =
            remainingItems.length > 0
                ? remainingItems
                    .map((item, index) => {
                        if (item.item_type === "product") {
                            const priceDisplay =
                                Number(item.price) === 0
                                    ? "Free"
                                    : `Rp${Number(item.price).toLocaleString("id-ID")}`;

                            return (
                                `**${index + 1}. ${item.product_name}**\n` +
                                `ID Item: #${item.id}\n` +
                                `Kategori: ${item.category}\n` +
                                `Harga: ${priceDisplay}`
                            );
                        }

                        return (
                            `**${index + 1}. Request Custom: ${item.request_name}**\n` +
                            `ID Item: #${item.id}\n` +
                            `Budget: Rp${Number(item.offered_budget || 0).toLocaleString("id-ID")}`
                        );
                    })
                    .join("\n\n")
                : "Keranjang sekarang kosong.";

        const embed = new EmbedBuilder()
            .setTitle("🗑️ Item Keranjang Dihapus")
            .setDescription(
                `Item berikut berhasil dihapus dari keranjang:\n\n` +
                `**${cartItem.product_name || cartItem.request_name || "Item"}**\n\n` +
                `Sisa keranjang:\n\n${cartText}`
            )
            .addFields({
                name: "Total Sekarang",
                value:
                    totalPrice === 0
                        ? "Rp0"
                        : `Rp${Number(totalPrice).toLocaleString("id-ID")}`,
                inline: true,
            })
            .setColor(0xed4245)
            .setTimestamp();

        return interaction.reply({
            embeds: [embed],
        });
    }
    // =======================
    // PUBLIC MODAL: TESTIMONIAL
    // =======================
    if (interaction.customId.startsWith("modal_testimonial_")) {
        const orderId = interaction.customId.replace("modal_testimonial_", "");

        const order = db
            .prepare("SELECT * FROM orders WHERE id = ?")
            .get(orderId);

        if (!order) {
            return interaction.reply({
                content: "❌ Data order tidak ditemukan.",
                ephemeral: true,
            });
        }

        if (interaction.user.id !== order.user_id) {
            return interaction.reply({
                content: "❌ Kamu tidak bisa memberi testimoni untuk order ini.",
                ephemeral: true,
            });
        }

        if (order.payment_status !== "paid") {
            return interaction.reply({
                content: "❌ Testimoni hanya bisa diberikan setelah pembayaran approved.",
                ephemeral: true,
            });
        }

        const ratingText = interaction.fields.getTextInputValue("testimonial_rating");
        const review = interaction.fields.getTextInputValue("testimonial_review");

        const rating = Number(ratingText);

        if (Number.isNaN(rating) || rating < 1 || rating > 5) {
            return interaction.reply({
                content: "❌ Rating tidak valid. Isi angka dari 1 sampai 5.",
                ephemeral: true,
            });
        }

        const existingTestimonial = db
            .prepare("SELECT * FROM testimonials WHERE user_id = ? AND product_name = ?")
            .get(interaction.user.id, order.product_name);

        if (existingTestimonial) {
            return interaction.reply({
                content: "✅ Kamu sudah pernah memberikan testimoni untuk order/produk ini.",
                ephemeral: true,
            });
        }

        db.prepare(`
            INSERT INTO testimonials (
                user_id,
                username,
                rating,
                review,
                product_name
            )
            VALUES (?, ?, ?, ?, ?)
        `).run(
            interaction.user.id,
            interaction.user.username,
            rating,
            review,
            order.product_name || "Produk LuciVoid"
        );

        const stars = "⭐".repeat(rating);

        const testimonialEmbed = new EmbedBuilder()
            .setTitle("⭐ Testimoni Customer")
            .setDescription(review)
            .addFields(
                {
                    name: "Customer",
                    value: `${interaction.user}`,
                    inline: true,
                },
                {
                    name: "Rating",
                    value: `${stars} (${rating}/5)`,
                    inline: true,
                },
                {
                    name: "Produk",
                    value: order.product_name || "-",
                    inline: false,
                }
            )
            .setColor(0xfee75c)
            .setThumbnail(interaction.user.displayAvatarURL({ dynamic: true }))
            .setFooter({
                text: "LuciVoid Studio • Customer Testimonial",
            })
            .setTimestamp();

        const testimonialChannel = interaction.guild.channels.cache.get(
            process.env.TESTIMONIALS_CHANNEL_ID
        );

        if (testimonialChannel) {
            await testimonialChannel.send({
                embeds: [testimonialEmbed],
            });
        }

        return interaction.reply({
            content: "✅ Terima kasih! Testimoni kamu berhasil dikirim.",
            ephemeral: true,
        });
    }
    // =======================
    // ADMIN MODAL: BUAT INVOICE CUSTOM
    // =======================
    if (interaction.customId.startsWith("modal_custom_invoice_")) {
        await interaction.deferReply({ ephemeral: true });

        try {
            if (!isAdmin(interaction.member)) {
                return interaction.editReply({
                    content: "❌ Kamu tidak punya akses untuk membuat invoice custom.",
                });
            }

            const ticketId = interaction.customId.replace("modal_custom_invoice_", "");

            const ticket = db
                .prepare("SELECT * FROM tickets WHERE id = ? AND status = 'open'")
                .get(ticketId);

            if (!ticket) {
                return interaction.editReply({
                    content: "❌ Ticket tidak ditemukan atau sudah ditutup.",
                });
            }

            const requestName = interaction.fields
                .getTextInputValue("custom_invoice_name")
                .trim();

            const amountText = interaction.fields
                .getTextInputValue("custom_invoice_amount")
                .trim();

            const paymentType = interaction.fields
                .getTextInputValue("custom_invoice_type")
                .trim();

            const deadline = interaction.fields
                .getTextInputValue("custom_invoice_deadline")
                .trim();

            const note = interaction.fields
                .getTextInputValue("custom_invoice_note")
                .trim();

            const amount = Number(amountText.replace(/\D/g, ""));

            if (!requestName) {
                return interaction.editReply({
                    content: "❌ Nama request custom tidak boleh kosong.",
                });
            }

            if (Number.isNaN(amount) || amount <= 0) {
                return interaction.editReply({
                    content: "❌ Nominal tagihan tidak valid. Gunakan angka, contoh: 200000.",
                });
            }

            const dueDate = new Date();
            dueDate.setHours(dueDate.getHours() + 24);

            const invoiceCode = `CINV-${new Date()
                .toISOString()
                .slice(0, 10)
                .replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`;

            const orderResult = db.prepare(`
                INSERT INTO orders (
                    user_id,
                    username,
                    product_id,
                    product_name,
                    order_type,
                    budget,
                    deadline,
                    request_detail,
                    status,
                    ticket_channel_id,
                    order_mode,
                    payment_due_at,
                    payment_status
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
                ticket.user_id,
                ticket.username,
                null,
                requestName,
                "custom_order",
                amount,
                deadline,
                note,
                "waiting_payment",
                ticket.channel_id,
                "custom_order",
                dueDate.toISOString(),
                "unpaid"
            );

            const orderId = orderResult.lastInsertRowid;

            db.prepare(`
                INSERT INTO invoices (
                    order_id,
                    invoice_code,
                    product_name,
                    total_amount,
                    dp_amount,
                    remaining_amount,
                    payment_method,
                    status
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
                orderId,
                invoiceCode,
                requestName,
                amount,
                amount,
                0,
                "Manual Transfer / QRIS",
                "unpaid"
            );

            db.prepare(`
                UPDATE tickets
                SET order_id = ?
                WHERE id = ?
            `).run(orderId, ticket.id);

            const member = await interaction.guild.members
                .fetch(ticket.user_id)
                .catch(() => null);

            if (member && process.env.WAITING_PAYMENT_ROLE_ID) {
                await member.roles
                    .add(process.env.WAITING_PAYMENT_ROLE_ID)
                    .catch(() => { });
            }

            const invoiceEmbed = new EmbedBuilder()
                .setTitle("🧾 Invoice Custom Order")
                .setDescription(
                    `Invoice custom order telah dibuat untuk <@${ticket.user_id}>.\n\n` +
                    "Silakan lakukan pembayaran sesuai nominal di bawah, lalu klik tombol **Saya Sudah Bayar** dan upload screenshot transaksi di ticket ini."
                )
                .addFields(
                    {
                        name: "Invoice Code",
                        value: invoiceCode,
                        inline: true,
                    },
                    {
                        name: "Order ID",
                        value: `#${orderId}`,
                        inline: true,
                    },
                    {
                        name: "Nama Request",
                        value: requestName,
                        inline: false,
                    },
                    {
                        name: "Jenis Pembayaran",
                        value: paymentType || "-",
                        inline: true,
                    },
                    {
                        name: "Total Tagihan",
                        value: `Rp${amount.toLocaleString("id-ID")}`,
                        inline: true,
                    },
                    {
                        name: "Deadline",
                        value: deadline || "-",
                        inline: false,
                    },
                    {
                        name: "Catatan Deal",
                        value: note || "-",
                        inline: false,
                    },
                    {
                        name: "Batas Pembayaran",
                        value: "1x24 jam setelah invoice dibuat",
                        inline: false,
                    }
                )
                .setColor(0xfee75c)
                .setFooter({
                    text: "LuciVoid Studio • Custom Order Invoice",
                })
                .setTimestamp();

            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`payment_confirm_${orderId}`)
                    .setLabel("Saya Sudah Bayar")
                    .setEmoji("💳")
                    .setStyle(ButtonStyle.Success)
            );

            const ticketChannel = interaction.guild.channels.cache.get(ticket.channel_id);

            if (!ticketChannel) {
                return interaction.editReply({
                    content: "❌ Channel ticket tidak ditemukan.",
                });
            }

            await ticketChannel.send({
                content: `<@${ticket.user_id}>`,
                embeds: [invoiceEmbed],
                components: [row],
            });

            const orderLogChannel = interaction.guild.channels.cache.get(
                process.env.ORDER_LOG_CHANNEL_ID
            );

            if (orderLogChannel) {
                await orderLogChannel.send({
                    embeds: [
                        new EmbedBuilder()
                            .setTitle("🧾 Invoice Custom Dibuat")
                            .addFields(
                                {
                                    name: "Admin",
                                    value: `${interaction.user}`,
                                    inline: true,
                                },
                                {
                                    name: "Customer",
                                    value: `<@${ticket.user_id}>`,
                                    inline: true,
                                },
                                {
                                    name: "Order ID",
                                    value: `#${orderId}`,
                                    inline: true,
                                },
                                {
                                    name: "Request",
                                    value: requestName,
                                    inline: false,
                                },
                                {
                                    name: "Nominal",
                                    value: `Rp${amount.toLocaleString("id-ID")}`,
                                    inline: true,
                                }
                            )
                            .setColor(0x2b2d31)
                            .setTimestamp(),
                    ],
                });
            }

            return interaction.editReply({
                content: `✅ Invoice custom berhasil dibuat untuk <@${ticket.user_id}>.`,
            });
        } catch (error) {
            console.error("❌ Error modal_custom_invoice:", error);

            return interaction.editReply({
                content:
                    "❌ Terjadi error saat membuat invoice custom. Cek terminal untuk detail error.",
            });
        }
    }
});

// =======================
// MESSAGE HANDLER: BUKTI PEMBAYARAN SCREENSHOT
// =======================
client.on(Events.MessageCreate, async (message) => {
    if (message.author.bot) return;
    if (!message.guild) return;

    const ticket = db
        .prepare("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'")
        .get(message.channel.id);

    if (!ticket) return;

    if (message.author.id !== ticket.user_id) return;

    const order = db
        .prepare(
            "SELECT * FROM orders WHERE ticket_channel_id = ? AND payment_status = 'unpaid' ORDER BY id DESC LIMIT 1"
        )
        .get(message.channel.id);

    if (!order) return;

    if (!message.attachments || message.attachments.size === 0) return;

    const attachment = message.attachments.first();

    const isImage =
        attachment.contentType &&
        attachment.contentType.startsWith("image/");

    if (!isImage) {
        return message.reply(
            "❌ Bukti pembayaran harus berupa gambar/screenshot transaksi."
        );
    }

    const existingPayment = db
        .prepare(
            "SELECT * FROM payments WHERE order_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1"
        )
        .get(order.id);

    if (existingPayment) {
        return message.reply(
            "⏳ Bukti pembayaran kamu sudah masuk dan sedang menunggu pengecekan admin."
        );
    }

    const paymentResult = db
        .prepare(`
      INSERT INTO payments (
        invoice_id,
        order_id,
        user_id,
        username,
        proof_url,
        status
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `)
        .run(
            0,
            order.id,
            message.author.id,
            message.author.username,
            attachment.url,
            "pending"
        );

    const paymentId = paymentResult.lastInsertRowid;

    const embed = new EmbedBuilder()
        .setTitle("💳 Bukti Pembayaran Dikirim")
        .setDescription(
            "Bukti pembayaran kamu sudah diterima dan sedang menunggu pengecekan admin."
        )
        .addFields(
            {
                name: "Order ID",
                value: `#${order.id}`,
                inline: true,
            },
            {
                name: "Customer",
                value: `${message.author}`,
                inline: true,
            },
            {
                name: "Status",
                value: "Menunggu Approve Admin",
                inline: true,
            }
        )
        .setImage(attachment.url)
        .setColor(0xfee75c)
        .setTimestamp();

    await message.reply({
        embeds: [embed],
    });

    const paymentLogChannel = message.guild.channels.cache.get(
        process.env.PAYMENT_LOG_CHANNEL_ID
    );

    if (paymentLogChannel) {
        const adminEmbed = new EmbedBuilder()
            .setTitle("💳 Bukti Pembayaran Masuk")
            .setDescription("Admin perlu mengecek bukti pembayaran berikut.")
            .addFields(
                {
                    name: "Order ID",
                    value: `#${order.id}`,
                    inline: true,
                },
                {
                    name: "Payment ID",
                    value: `#${paymentId}`,
                    inline: true,
                },
                {
                    name: "Customer",
                    value: `${message.author}`,
                    inline: true,
                },
                {
                    name: "Ticket",
                    value: `${message.channel}`,
                    inline: true,
                },
                {
                    name: "Total",
                    value: `Rp${order.budget.toLocaleString("id-ID")}`,
                    inline: true,
                }
            )
            .setImage(attachment.url)
            .setColor(0xfee75c)
            .setTimestamp();

        const adminButtons = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`payment_approve_${order.id}_${paymentId}`)
                .setLabel("Approve Payment")
                .setEmoji("✅")
                .setStyle(ButtonStyle.Success),

            new ButtonBuilder()
                .setCustomId(`payment_reject_${order.id}_${paymentId}`)
                .setLabel("Reject Payment")
                .setEmoji("❌")
                .setStyle(ButtonStyle.Danger)
        );

        await paymentLogChannel.send({
            embeds: [adminEmbed],
            components: [adminButtons],
        });
    }
});

client.login(process.env.BOT_TOKEN);