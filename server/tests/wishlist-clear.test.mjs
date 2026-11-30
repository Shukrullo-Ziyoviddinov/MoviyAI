import test from 'node:test';
import assert from 'node:assert/strict';
import { Wishlist } from '../dist/models/Wishlist.js';
import { clearWishlist } from '../dist/services/wishlist.service.js';

test('clearing wishlist is owner scoped, includes every row, and does not delete catalogue movies', async () => {
  const original=Wishlist.deleteMany;
  const rows=[{userId:'owner',movieId:1},{userId:'owner',movieId:2},{userId:'other',movieId:1}];
  Wishlist.deleteMany=async filter=>{
    assert.deepEqual(filter,{userId:'owner'});
    const before=rows.length;
    for(let i=rows.length-1;i>=0;i--)if(rows[i].userId===filter.userId)rows.splice(i,1);
    return {deletedCount:before-rows.length};
  };
  try {
    assert.deepEqual(await clearWishlist('owner'),{removedCount:2});
    assert.deepEqual(rows,[{userId:'other',movieId:1}]);
    assert.deepEqual(await clearWishlist('owner'),{removedCount:0});
  } finally { Wishlist.deleteMany=original; }
});
