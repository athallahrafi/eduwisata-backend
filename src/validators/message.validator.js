import { z } from 'zod'

export const listMessagesSchema = {
  query: z.object({
    box: z.enum(['inbox', 'sent', 'all']).default('inbox'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  }),
}

export const sendMessageSchema = {
  body: z
    .object({
      recipientId: z.string().min(1, 'Penerima wajib dipilih').max(80),
      subject: z.string().trim().max(200).optional().nullable(),
      body: z.string().trim().min(1, 'Isi pesan tidak boleh kosong').max(5000),
    })
    .strict(),
}

export const messageIdParamSchema = {
  params: z.object({
    id: z.string().min(1, 'ID pesan wajib diisi'),
  }),
}

export const peerIdParamSchema = {
  params: z.object({
    userId: z.string().min(1, 'ID pengguna wajib diisi'),
  }),
}
