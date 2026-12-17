
const db = require('../config/db');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { serializeTransaction } = require('../serializers');
const emailService = require('../services/email.service');
const { generate4DigitCode, hashCode, verifyCode } = require('../utils/generateCode');
const { encryptMessageContent } = require('../services/message.service');
const { ensureListingStatusSchema } = require('../services/listingStatusSchema.service');

/**
 * Generates a human-friendly unique reference code e.g. TL-2026-B8A2
 */
function generateReferenceNo() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 4; i++) {
    rand += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `TL-2026-${rand}`;
}

/**
 * Post a transaction update or card into the conversation thread
 */
async function syncTransactionToChat({
  listingId,
  buyerId,
  sellerId,
  transactionId,
  referenceNo,
  content,
  isSystem = false,
  io = null
}) {
  try {
    const userA = buyerId < sellerId ? buyerId : sellerId;
    const userB = buyerId < sellerId ? sellerId : buyerId;

    let conv = await db('conversations')
      .where({ user_one_id: userA, user_two_id: userB, listing_id: listingId })
      .first();

    if (!conv) {
      const convId = require('crypto').randomUUID();
      conv = {
        id: convId,
        listing_id: listingId,
        user_one_id: userA,
        user_two_id: userB,
        last_message: isSystem ? content : encryptMessageContent(content),
        last_message_at: new Date()
      };
      await db('conversations').insert(conv);
    } else {
      await db('conversations').where({ id: conv.id }).update({
        last_message: isSystem ? content : encryptMessageContent(content),
        last_message_at: new Date()
      });
    }

    const msgId = require('crypto').randomUUID();
    const newMsg = {
      id: msgId,
      conversation_id: conv.id,
      sender_id: buyerId,
      receiver_id: sellerId,
      content,
      is_read: false,
      is_system_message: Boolean(isSystem),
      transaction_id: transactionId,
      created_at: new Date()
    };
    await db('messages').insert(newMsg);

    if (io) {
      const tx = await db('transactions').where({ id: transactionId }).first();
      const listing = listingId ? await db('listings').where({ id: listingId }).first() : null;
      io.to(`conv:${conv.id}`).emit('chat:message', {
        id: msgId,
        conversationId: conv.id,
        senderId: newMsg.sender_id,
        receiverId: newMsg.receiver_id,
        content,
        isRead: false,
        isSystemMessage: newMsg.is_system_message,
        transactionId,
        transaction: tx ? {
          id: tx.id,
          referenceNo: tx.reference_no,
          listingId: tx.listing_id,
          listingTitle: listing?.title || '',
          amount: parseFloat(tx.amount || 0),
          paymentMethod: tx.payment_method,
          selectedVariation: tx.selected_variation,
          status: tx.status
        } : null,
        timestamp: newMsg.created_at.toISOString()
      });

      io.to(`conv:${conv.id}`).emit('chat:deal_updated', {
        transactionId,
        referenceNo,
        listingTitle: listing?.title || '',
        status: tx ? tx.status : 'updated'
      });
    }
  } catch (err) {
    console.error('Failed to sync transaction to chat:', err);
  }
}

/**
 * Get all transactions for current user (as buyer or seller)
 */
const getTransactions = asyncHandler(async (req, res) => {
  const { status = 'all' } = req.query;
  const userId = req.user.id;
  const isAdmin = req.user.role === 'admin';

  let query = db('transactions')
    .join('listings', 'transactions.listing_id', 'listings.id')
    .join('users as seller', 'transactions.seller_id', 'seller.id')
    .join('users as buyer', 'transactions.buyer_id', 'buyer.id');

  if (!isAdmin) {
    query = query.where((builder) => {
      builder.where('transactions.seller_id', userId).orWhere('transactions.buyer_id', userId);
    });
  }

  if (status && status !== 'all') {
    query = query.where('transactions.status', status);
  }

  const hasListingDeletedAt = await db.schema.hasColumn('listings', 'deleted_at').catch(() => false);

  const transactions = await query
    .select(
      'transactions.*',
      'listings.title as listing_title',
      'listings.status as listing_status',
      hasListingDeletedAt ? 'listings.deleted_at as listing_deleted_at' : db.raw('NULL as listing_deleted_at'),
      hasListingDeletedAt ? 'listings.deletion_reason as listing_deletion_reason' : db.raw('NULL as listing_deletion_reason'),
      'seller.name as seller_name',
      'seller.avatar_url as seller_avatar',
      'buyer.name as buyer_name',
      'buyer.avatar_url as buyer_avatar'
    )
    .orderBy('transactions.created_at', 'desc');

  // Fetch listing media
  const listingIds = [...new Set(transactions.map((t) => t.listing_id).filter(Boolean))];
  const mediaRows = listingIds.length > 0
    ? await db('listing_media').whereIn('listing_id', listingIds).orderBy('display_order', 'asc')
    : [];

  const formatted = transactions.map((t) => {
    const primaryImg = mediaRows.find((m) => m.listing_id === t.listing_id)?.media_url || '';
    return serializeTransaction(t, primaryImg);
  });

  res.status(200).json({
    status: 'success',
    data: {
      transactions: formatted
    }
  });
});

/**
 * Get single transaction by ID
 */
const getTransactionById = asyncHandler(async (req, res, next) => {
  const { id } = req.params;

  const hasListingDeletedAt = await db.schema.hasColumn('listings', 'deleted_at').catch(() => false);

  const t = await db('transactions')
    .join('listings', 'transactions.listing_id', 'listings.id')
    .join('users as seller', 'transactions.seller_id', 'seller.id')
    .join('users as buyer', 'transactions.buyer_id', 'buyer.id')
    .where('transactions.id', id)
    .select(
      'transactions.*',
      'listings.title as listing_title',
      'listings.status as listing_status',
      hasListingDeletedAt ? 'listings.deleted_at as listing_deleted_at' : db.raw('NULL as listing_deleted_at'),
      hasListingDeletedAt ? 'listings.deletion_reason as listing_deletion_reason' : db.raw('NULL as listing_deletion_reason'),
      'seller.name as seller_name',
      'seller.avatar_url as seller_avatar',
      'buyer.name as buyer_name',
      'buyer.avatar_url as buyer_avatar'
    )
    .first();

  if (!t) {
    return next(new AppError('Transaction not found.', 404));
  }

  if (req.user.id !== t.seller_id && req.user.id !== t.buyer_id && req.user.role !== 'admin') {
    return next(new AppError('Unauthorized to view this transaction.', 403));
  }

  const media = await db('listing_media').where({ listing_id: t.listing_id }).orderBy('display_order', 'asc').first();
  const primaryImg = media?.media_url || '';

  res.status(200).json({
    status: 'success',
    data: {
      transaction: serializeTransaction(t, primaryImg)
    }
  });
});

/**
 * Create a direct student transaction (from Buy Now or accepted Barter)
 */
const createTransaction = asyncHandler(async (req, res, next) => {
  const {
    listingId,
    sellerId,
    tradeMode = 'buy_sell',
    amount,
    finalPrice,
    paymentMethod = 'cash',
    swapOfferId,
    notes,
    selectedVariation,
    variationId
  } = req.body;

  await ensureListingStatusSchema();

  const targetListingId = listingId;
  // SECURITY: Always use the authenticated user as buyer — never trust client-supplied buyerId
  const targetBuyerId = req.user.id;
  const targetAmount = Number(amount ?? finalPrice ?? 0);

  const listing = await db('listings').where({ id: targetListingId }).first();
  if (!listing) {
    return next(new AppError('Listing not found.', 404));
  }

  const requestedTradeMode = tradeMode || listing?.trade_mode || 'buy_sell';
  const normalizedTradeMode = requestedTradeMode === 'barter'
    ? 'swap'
    : ['donation', 'free'].includes(requestedTradeMode)
      ? 'free_donation'
      : requestedTradeMode === 'flash' ? 'buy_sell' : requestedTradeMode;

  // SECURITY: Validate sellerId matches the listing's actual owner
  const actualSellerId = listing.seller_id;
  if (sellerId && sellerId !== actualSellerId) {
    return next(new AppError('Seller ID does not match the listing owner.', 400));
  }

  if (targetBuyerId === actualSellerId) {
    return next(new AppError('You cannot create a transaction with yourself.', 400));
  }

  // Prevent duplicate active transaction on the same listing for this buyer
  const existingPending = await db('transactions')
    .where({ listing_id: targetListingId, buyer_id: targetBuyerId, status: 'pending' })
    .first();

  if (existingPending) {
    const media = await db('listing_media').where({ listing_id: targetListingId }).first();
    return res.status(200).json({
      status: 'success',
      message: 'Transaction already active.',
      data: {
        transaction: serializeTransaction(existingPending, media?.media_url || '')
      }
    });
  }

  // Reject stale listing cards and direct API requests for sold, reserved,
  // deleted, or otherwise unavailable inventory.
  if (listing.status !== 'active' || Number(listing.quantity ?? 1) <= 0) {
    return next(new AppError('This item is no longer available. The seller may have sold it or another student may have reserved it.', 409));
  }

  const txId = require('crypto').randomUUID();
  const referenceNo = generateReferenceNo();

  // Generate cryptographically secure 4-digit handshake code for buyer verification
  const handshakeCode = generate4DigitCode().slice(0, 4);
  const handshakeCodeHash = await hashCode(handshakeCode);

  const newTx = {
    id: txId,
    reference_no: referenceNo,
    listing_id: targetListingId,
    seller_id: actualSellerId,
    buyer_id: targetBuyerId,
    swap_offer_id: swapOfferId || null,
    trade_mode: normalizedTradeMode,
    amount: targetAmount,
    payment_method: paymentMethod || 'cash',
    payment_status: paymentMethod === 'free' ? 'paid' : 'unpaid',
    status: 'pending',
    verification_code_hash: handshakeCodeHash,
    handshake_code_sent_at: new Date(),
    failed_handshake_attempts: 0,
    selected_variation: selectedVariation ? String(selectedVariation).trim() : null,
    variation_id: variationId || null,
    notes: notes ? notes.trim() : null
  };

  const [hasVariationCol, hasVariationIdCol, hasHandshakeSentCol] = await Promise.all([
    db.schema.hasColumn('transactions', 'selected_variation').catch(() => false),
    db.schema.hasColumn('transactions', 'variation_id').catch(() => false),
    db.schema.hasColumn('transactions', 'handshake_code_sent_at').catch(() => false)
  ]);
  const txInsertData = { ...newTx };
  if (!hasVariationCol) delete txInsertData.selected_variation;
  if (!hasVariationIdCol) delete txInsertData.variation_id;
  if (!hasHandshakeSentCol) delete txInsertData.handshake_code_sent_at;

  const orderQuantity = Math.max(1, parseInt(req.body.quantity, 10) || (notes?.match(/Qty:\s*(\d+)/i) ? parseInt(notes.match(/Qty:\s*(\d+)/i)[1], 10) : 1));
  if (orderQuantity > Math.max(1, Number(listing.quantity ?? 1))) {
    return next(new AppError('The requested quantity is greater than the available stock.', 409));
  }

  // Persist quantity in the existing notes field so the handshake completion
  // path can decrement the correct stock amount without a schema migration.
  newTx.notes = [notes && notes.trim(), `Qty: ${orderQuantity}`].filter(Boolean).join('\n');
  txInsertData.notes = newTx.notes;

  await db.transaction(async (trx) => {
    // Lock and re-check the authoritative row inside the same transaction.
    // This closes the race where two buyers submit after reading the same
    // active listing, or a seller marks it sold while checkout is in progress.
    const lockedListing = await trx('listings')
      .where({ id: targetListingId })
      .forUpdate()
      .first();

    if (!lockedListing || lockedListing.status !== 'active' || Number(lockedListing.quantity ?? 1) <= 0) {
      throw new AppError('This item is no longer available. It has been sold or reserved by another student.', 409);
    }

    const availableQuantity = Math.max(1, Number(lockedListing.quantity ?? 1));
    if (orderQuantity > availableQuantity) {
      throw new AppError('The requested quantity is greater than the available stock.', 409);
    }

    await trx('transactions').insert(txInsertData);
    // Reserve the listing for the pending handshake. This prevents another
    // buyer from creating a competing order before the first deal completes
    // or is cancelled. Completion decrements stock; cancellation reactivates it.
    await trx('listings')
      .where({ id: targetListingId })
      .update({ status: 'reserved', updated_at: new Date() });
  });

  // Sync to chat conversation
  const io = req.app.get('io');
  const variationText = selectedVariation ? `\n• Option: ${selectedVariation}` : '';
  const itemTitle = listing.title || 'Item';
  const dealMessageContent = `[ORDER CONFIRMED]\n• Item: "${itemTitle}"${variationText}\n• Amount: ₱${Number(targetAmount).toLocaleString()} (${paymentMethod.toUpperCase()})\n• Order Reference: #${referenceNo}\n\nLet's coordinate our campus meetup location and time right here!`;
  await syncTransactionToChat({
    listingId: targetListingId,
    buyerId: targetBuyerId,
    sellerId: actualSellerId,
    transactionId: txId,
    referenceNo,
    content: dealMessageContent,
    isSystem: false,
    io
  });

  // Dispatch transaction confirmation emails (awaited for serverless resilience)
  try {
    const [buyerUser, sellerUser] = await Promise.all([
      db('users').where({ id: targetBuyerId }).first(),
      db('users').where({ id: actualSellerId }).first()
    ]);
    if (buyerUser && sellerUser) {
      await Promise.allSettled([
        emailService.sendOrderPlacedBuyerEmail(buyerUser, sellerUser, newTx, listing, req, handshakeCode),
        emailService.sendNewOrderSellerEmail(sellerUser, buyerUser, newTx, listing, req)
      ]);
    }
  } catch (emailErr) {
    console.error('[TRANSACTION EMAIL] Error dispatching order confirmation emails:', emailErr.message);
  }

  let primaryImage = '';
  try {
    const media = await db('listing_media').where({ listing_id: targetListingId }).first();
    primaryImage = media?.media_url || '';
  } catch (mediaError) {
    console.warn('[TRANSACTION] Order created but listing media lookup failed:', mediaError.message);
  }
  const serialized = serializeTransaction(newTx, primaryImage);

  const isBuyer = req.user.id === targetBuyerId;

  res.status(201).json({
    status: 'success',
    message: `Transaction ${referenceNo} created successfully. Coordinate meeting details with the student directly in chat!`,
    data: {
      transaction: serialized,
      handshakeCode: isBuyer ? handshakeCode : undefined
    }
  });
});

/**
 * Mark transaction as completed (by buyer, seller, or admin)
 */
/**
 * Record one participant's independent confirmation of the physical exchange.
 * The seller must validate the buyer's one-time handshake code. The buyer
 * independently confirms receipt. Completion is atomic and requires both.
 */
const confirmHandshake = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { handshakeCode } = req.body || {};
  const now = new Date();

  const result = await db.transaction(async (trx) => {
    const tx = await trx('transactions').where({ id }).forUpdate().first();
    if (!tx) throw new AppError('Transaction not found.', 404);

    const isBuyer = req.user.id === tx.buyer_id;
    const isSeller = req.user.id === tx.seller_id;
    const isAdmin = req.user.role === 'admin';
    if (!isBuyer && !isSeller && !isAdmin) {
      throw new AppError('Only the buyer and seller can confirm this handshake.', 403);
    }

    // Admins retain the existing dispute-resolution override for pending or
    // disputed orders. This is audited separately; it never impersonates a student.
    if (isAdmin) {
      if (!['pending', 'disputed'].includes(tx.status)) {
        throw new AppError(`This transaction cannot be overridden because it is ${tx.status}.`, 400);
      }
      const completedAt = new Date();
      await trx('transactions').where({ id }).update({
        status: 'completed',
        completed_at: completedAt,
        handshake_completed_at: completedAt,
        completion_override_by: req.user.id
      });
      const targetListing = await trx('listings').where({ id: tx.listing_id }).first();
      if (targetListing) {
        const orderQty = Math.max(1, (tx.notes?.match(/Qty:\s*(\d+)/i) ? parseInt(tx.notes.match(/Qty:\s*(\d+)/i)[1], 10) : 1));
        const newQty = Math.max(0, (targetListing.quantity !== undefined ? targetListing.quantity : 1) - orderQty);
        const updates = { quantity: newQty };
        if (newQty === 0) {
          updates.status = 'sold';
        } else {
          updates.status = 'active';
        }
        await trx('listings').where({ id: tx.listing_id }).update(updates);
      }
      return {
        completed: true,
        adminOverride: true,
        buyerConfirmedAt: tx.buyer_confirmed_at || null,
        sellerConfirmedAt: tx.seller_confirmed_at || null,
        status: 'completed',
        transaction: tx
      };
    }

    if (tx.status !== 'pending') {
      throw new AppError(`This transaction cannot be confirmed because it is ${tx.status}.`, 400);
    }

    const patch = {};
    if (isSeller && !tx.seller_confirmed_at) {
      if (tx.handshake_locked_until && new Date() < new Date(tx.handshake_locked_until)) {
        const remainingMins = Math.ceil((new Date(tx.handshake_locked_until).getTime() - Date.now()) / 60000);
        throw new AppError(`Handshake verification is locked. Try again in ${remainingMins} minute(s).`, 429);
      }
      if (!tx.verification_code_hash) {
        throw new AppError('This order does not have a valid handshake code. Contact TradeLink Help & Safety for assistance.', 409);
      }
      {
        if (!/^\d{4}$/.test(String(handshakeCode || '').trim())) {
          throw new AppError('Enter the buyer’s 4-digit handshake code to verify the in-person exchange.', 400);
        }
        const matches = await verifyCode(String(handshakeCode).trim(), tx.verification_code_hash);
        if (!matches) {
          const attempts = Number(tx.failed_handshake_attempts || 0) + 1;
          const lockPatch = attempts >= 3
            ? { failed_handshake_attempts: attempts, handshake_locked_until: new Date(Date.now() + 15 * 60 * 1000) }
            : { failed_handshake_attempts: attempts };
          await trx('transactions').where({ id }).update(lockPatch);
          return {
            error: attempts >= 3
              ? 'Incorrect code. Verification is locked for 15 minutes after 3 failed attempts.'
              : `Incorrect code. ${3 - attempts} attempt(s) remaining.`,
            errorStatus: attempts >= 3 ? 429 : 400
          };
        }
      }
      patch.seller_confirmed_at = now;
      patch.failed_handshake_attempts = 0;
      patch.handshake_locked_until = null;
    }

    if (isBuyer && !tx.buyer_confirmed_at) {
      if (!tx.seller_confirmed_at) {
        throw new AppError('The seller must first verify your one-time code at the meetup.', 409);
      }
      patch.buyer_confirmed_at = now;
    }

    const buyerConfirmedAt = tx.buyer_confirmed_at || patch.buyer_confirmed_at || null;
    const sellerConfirmedAt = tx.seller_confirmed_at || patch.seller_confirmed_at || null;
    const completed = Boolean(buyerConfirmedAt && sellerConfirmedAt);

    if (completed) {
      patch.status = 'completed';
      patch.completed_at = now;
      patch.handshake_completed_at = now;
      // Mark monetary methods settled only after both students confirm. Barter
      // and free-donation orders are not cash payments.
      if (!['barter', 'free'].includes(String(tx.payment_method || '').toLowerCase())) {
        patch.payment_status = 'paid';
      }
    }

    if (Object.keys(patch).length) {
      await trx('transactions').where({ id }).update(patch);
    }
    if (completed) {
      const targetListing = await trx('listings').where({ id: tx.listing_id }).first();
      if (targetListing) {
        const orderQty = Math.max(1, (tx.notes?.match(/Qty:\s*(\d+)/i) ? parseInt(tx.notes.match(/Qty:\s*(\d+)/i)[1], 10) : 1));
        const newQty = Math.max(0, (targetListing.quantity !== undefined ? targetListing.quantity : 1) - orderQty);
        const updates = { quantity: newQty };
        if (newQty === 0) {
          updates.status = 'sold';
        } else {
          updates.status = 'active';
        }
        await trx('listings').where({ id: tx.listing_id }).update(updates);
      }
    }

    return {
      completed,
      buyerConfirmedAt,
      sellerConfirmedAt,
      status: completed ? 'completed' : 'pending',
      transaction: tx
    };
  });

  if (result.error) {
    return next(new AppError(result.error, result.errorStatus));
  }

  if (result.completed) {
    const tx = result.transaction;
    const io = req.app.get('io');
    const listing = await db('listings').where({ id: tx.listing_id }).first();
    await syncTransactionToChat({
      listingId: tx.listing_id,
      buyerId: tx.buyer_id,
      sellerId: tx.seller_id,
      transactionId: tx.id,
      referenceNo: tx.reference_no,
      content: result.adminOverride
        ? `[Admin Resolution] An administrator completed order #${tx.reference_no} (${listing?.title || 'Campus item'}) after review. This is an administrative resolution, not a record of either student's personal confirmation.`
        : `[Handshake Completed] Both students confirmed the physical exchange for order #${tx.reference_no} (${listing?.title || 'Campus item'}). The transaction is now complete. Thank you for trading safely on campus!`,
      isSystem: true,
      io
    });

    try {
      const [buyerUser, sellerUser] = await Promise.all([
        db('users').where({ id: tx.buyer_id }).first(),
        db('users').where({ id: tx.seller_id }).first()
      ]);
      if (buyerUser && sellerUser && listing) {
        await Promise.allSettled([
          emailService.sendOrderStatusUpdateEmail(buyerUser, sellerUser, tx, listing, 'completed', '', req),
          emailService.sendOrderStatusUpdateEmail(sellerUser, buyerUser, tx, listing, 'completed', '', req)
        ]);
      }
    } catch (emailErr) {
      console.error('[TRANSACTION EMAIL] Error dispatching completion emails:', emailErr.message);
    }
  } else {
    const tx = result.transaction;
    const io = req.app.get('io');
    // Seller has verified the in-person code; notify the buyer that their confirmation is next.
    if (req.user.id === tx.seller_id && result.sellerConfirmedAt) {
      try {
        const [buyer, seller, listing] = await Promise.all([
          db('users').where({ id: tx.buyer_id }).first(),
          db('users').where({ id: tx.seller_id }).first(),
          db('listings').where({ id: tx.listing_id }).first()
        ]);
        if (buyer && seller && listing) {
          await emailService.sendOrderStatusUpdateEmail(buyer, seller, tx, listing, 'handover_confirmed', 'The seller verified the private handover code. Please confirm receipt in TradeLink to complete this transaction.', req);
        }
      } catch (emailErr) {
        console.error('[TRANSACTION EMAIL] Handover confirmation email failed:', emailErr.message);
      }
    }
    await syncTransactionToChat({
      listingId: tx.listing_id,
      buyerId: tx.buyer_id,
      sellerId: tx.seller_id,
      transactionId: tx.id,
      referenceNo: tx.reference_no,
      content: req.user.id === tx.seller_id
        ? `[Handshake Update] Seller verification completed for order #${tx.reference_no}. Waiting for the buyer’s independent confirmation.`
        : `[Handshake Update] Buyer confirmation recorded for order #${tx.reference_no}. Waiting for seller verification.`,
      isSystem: true,
      io
    });
  }

  res.status(200).json({
    status: 'success',
    message: result.adminOverride
      ? 'The transaction was completed by an administrator after review.'
      : result.completed
        ? 'Both parties confirmed. The transaction is complete!'
        : 'Your confirmation has been recorded. The transaction will complete after the other party confirms.',
    data: {
      status: result.status,
      completed: result.completed,
      buyerConfirmedAt: result.buyerConfirmedAt,
      sellerConfirmedAt: result.sellerConfirmedAt,
      adminOverride: Boolean(result.adminOverride),
      completionOverrideBy: result.adminOverride ? req.user.id : null
    }
  });
});

// Backward-compatible endpoint: completion now follows the same two-party handshake.
/**
 * Re-issue the buyer's private meetup code to their registered email.
 * The code is never returned by this endpoint or exposed to the seller.
 */
const requestHandshakeCode = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const prepared = await db.transaction(async (trx) => {
    const tx = await trx('transactions').where({ id }).forUpdate().first();
    if (!tx) throw new AppError('Transaction not found.', 404);
    if (req.user.id !== tx.buyer_id) {
      throw new AppError('Only the buyer can request their private handshake code.', 403);
    }
    if (tx.status !== 'pending' || tx.seller_confirmed_at) {
      throw new AppError('A new code can only be issued before the seller verifies the handover.', 409);
    }

    const now = new Date();
    if (tx.handshake_locked_until && now < new Date(tx.handshake_locked_until)) {
      throw new AppError('Handshake verification is temporarily locked. Please contact TradeLink Help & Safety.', 429);
    }
    if (tx.handshake_code_sent_at) {
      const elapsedMs = now.getTime() - new Date(tx.handshake_code_sent_at).getTime();
      if (elapsedMs < 60 * 1000) {
        const waitSeconds = Math.ceil((60 * 1000 - elapsedMs) / 1000);
        throw new AppError(`Please wait ${waitSeconds} second(s) before requesting another email.`, 429);
      }
    }

    const [buyer, seller, listing] = await Promise.all([
      trx('users').where({ id: tx.buyer_id }).first(),
      trx('users').where({ id: tx.seller_id }).first(),
      trx('listings').where({ id: tx.listing_id }).first()
    ]);
    if (!buyer?.email) {
      throw new AppError('Your account does not have a registered email address. Contact TradeLink Help & Safety.', 409);
    }

    const handshakeCode = generate4DigitCode().slice(0, 4);
    const verificationCodeHash = await hashCode(handshakeCode);
    await trx('transactions').where({ id }).update({
      verification_code_hash: verificationCodeHash,
      failed_handshake_attempts: 0,
      handshake_locked_until: null,
      handshake_code_sent_at: now
    });

    return { tx, buyer, seller, listing, handshakeCode };
  });

  try {
    const delivery = await emailService.sendOrderPlacedBuyerEmail(
      prepared.buyer,
      prepared.seller,
      prepared.tx,
      prepared.listing,
      req,
      prepared.handshakeCode
    );
    if (delivery && delivery.ok === false) {
      return next(new AppError('The code email could not be sent. Please try again in one minute or contact TradeLink Help & Safety.', 503));
    }
  } catch (emailErr) {
    console.error('[HANDSHAKE EMAIL] Failed to re-send buyer meetup code:', emailErr.message);
    return next(new AppError('The code email could not be sent. Please try again in one minute or contact TradeLink Help & Safety.', 503));
  }

  res.status(200).json({
    status: 'success',
    message: 'A new private handshake code has been sent to your registered email address.'
  });
});

const completeTransaction = confirmHandshake;

/**
 * Cancel a transaction
 */
const cancelTransaction = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { reason = 'Cancelled by mutual agreement' } = req.body;

  const tx = await db('transactions').where({ id }).first();
  if (!tx) {
    return next(new AppError('Transaction not found.', 404));
  }

  if (req.user.id !== tx.seller_id && req.user.id !== tx.buyer_id && req.user.role !== 'admin') {
    return next(new AppError('Unauthorized to cancel this transaction.', 403));
  }

  const canCancelStatus = req.user.role === 'admin'
    ? ['pending', 'disputed'].includes(tx.status)
    : tx.status === 'pending';
  if (!canCancelStatus) {
    return next(new AppError('Only pending transactions can be cancelled. Administrators may also resolve disputed transactions.', 409));
  }

  if (req.user.role !== 'admin' && (tx.seller_confirmed_at || tx.buyer_confirmed_at)) {
    return next(new AppError('This exchange has entered the handover stage and can no longer be cancelled. Contact TradeLink Help & Safety for assistance.', 409));
  }

  await db.transaction(async (trx) => {
    await trx('transactions').where({ id }).update({
      status: 'cancelled',
      cancelled_at: new Date(),
      cancellation_reason: reason.trim()
    });

    // Restore listing to active if it was reserved
    const listing = await trx('listings').where({ id: tx.listing_id }).first();
    if (listing && listing.status === 'reserved') {
      await trx('listings').where({ id: tx.listing_id }).update({ status: 'active' });
    }
  });

  // Sync cancellation system event to chat
  const io = req.app.get('io');
  const cancelledListing = await db('listings').where({ id: tx.listing_id }).first();
  const cancelledTitle = cancelledListing?.title || 'Item';
  await syncTransactionToChat({
    listingId: tx.listing_id,
    buyerId: tx.buyer_id,
    sellerId: tx.seller_id,
    transactionId: tx.id,
    referenceNo: tx.reference_no,
    content: `[Deal Cancelled] Order #${tx.reference_no} for "${cancelledTitle}" was CANCELLED (${reason.trim()}). The item has been re-listed on the campus catalog.`,
    isSystem: true,
    io
  });

  // Dispatch cancellation emails (awaited for serverless resilience)
  try {
    const [buyerUser, sellerUser, listing] = await Promise.all([
      db('users').where({ id: tx.buyer_id }).first(),
      db('users').where({ id: tx.seller_id }).first(),
      db('listings').where({ id: tx.listing_id }).first()
    ]);
    if (buyerUser && sellerUser && listing) {
      await Promise.allSettled([
        emailService.sendOrderStatusUpdateEmail(buyerUser, sellerUser, tx, listing, 'cancelled', reason.trim(), req),
        emailService.sendOrderStatusUpdateEmail(sellerUser, buyerUser, tx, listing, 'cancelled', reason.trim(), req)
      ]);
    }
  } catch (emailErr) {
    console.error('[TRANSACTION EMAIL] Error dispatching cancellation emails:', emailErr.message);
  }

  res.status(200).json({
    status: 'success',
    message: 'Transaction cancelled.',
    data: {
      status: 'cancelled'
    }
  });
});

/**
 * Update transaction status (for admin mediation or general status changes)
 */
const updateTransactionStatus = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { status, reason } = req.body;

  const VALID_STATUSES = ['pending', 'confirmed', 'completed', 'cancelled', 'disputed'];
  if (!status || !VALID_STATUSES.includes(status)) {
    return next(new AppError(`Invalid status. Allowed values: ${VALID_STATUSES.join(', ')}`, 400));
  }

  if (status === 'completed') {
    return completeTransaction(req, res, next);
  }
  if (status === 'cancelled') {
    req.body.reason = reason;
    return cancelTransaction(req, res, next);
  }

  const tx = await db('transactions').where({ id }).first();
  if (!tx) {
    return next(new AppError('Transaction not found.', 404));
  }

  if (req.user.id !== tx.seller_id && req.user.id !== tx.buyer_id && req.user.role !== 'admin') {
    return next(new AppError('Unauthorized.', 403));
  }

  if (tx.status !== status) {
    await db('transactions').where({ id }).update({ status });
    try {
      const [buyer, seller, listing] = await Promise.all([
        db('users').where({ id: tx.buyer_id }).first(),
        db('users').where({ id: tx.seller_id }).first(),
        db('listings').where({ id: tx.listing_id }).first()
      ]);
      if (buyer && seller && listing) {
        await Promise.allSettled([
          emailService.sendOrderStatusUpdateEmail(buyer, seller, tx, listing, status, reason || '', req),
          emailService.sendOrderStatusUpdateEmail(seller, buyer, tx, listing, status, reason || '', req)
        ]);
      }
    } catch (emailErr) {
      console.error('[TRANSACTION EMAIL] Status update email failed:', emailErr.message);
    }
  }

  res.status(200).json({
    status: 'success',
    message: `Transaction status updated to ${status}.`
  });
});

module.exports = {
  getTransactions,
  getTransactionById,
  createTransaction,
  completeTransaction,
  confirmHandshake,
  requestHandshakeCode,
  cancelTransaction,
  updateTransactionStatus
};
