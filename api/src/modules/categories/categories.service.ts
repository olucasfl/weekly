import { notFound } from '../../lib/routes.js';
import { prisma } from '../../lib/prisma.js';

export type CategoryRecord = { id: string; name: string; color: string; userId: string };

export async function listCategories(userId: string) {
  return prisma.category.findMany({ where: { userId }, orderBy: { name: 'asc' } });
}

export async function createCategory(userId: string, input: { name: string; color: string }) {
  return prisma.category.create({ data: { userId, name: input.name, color: input.color } });
}

export async function updateCategory(userId: string, id: string, input: Partial<CategoryRecord>) {
  const existing = await prisma.category.findFirst({ where: { id, userId } });
  if (!existing) {
    throw notFound('Categoria não encontrada');
  }

  return prisma.category.update({ where: { id }, data: { name: input.name, color: input.color } });
}

export async function deleteCategory(userId: string, id: string) {
  const existing = await prisma.category.findFirst({ where: { id, userId } });
  if (!existing) {
    throw notFound('Categoria não encontrada');
  }

  await prisma.category.delete({ where: { id } });
  return { success: true };
}

/**
 * Garante que a categoria existe E é do usuário.
 *
 * Sem isto, `categoryId` era gravado como veio: um id de outra pessoa entrava
 * (a chave estrangeira só exige que a linha exista) e o nome e a cor dela
 * voltavam no `include` da lista. Agora que qualquer um liga o MCP, e a IA
 * monta ids sozinha, a porta precisa conferir.
 */
export async function assertOwnCategory(userId: string, categoryId: string | null | undefined) {
  if (!categoryId) return;
  const found = await prisma.category.findFirst({ where: { id: categoryId, userId }, select: { id: true } });
  if (!found) throw notFound('Categoria não encontrada');
}
