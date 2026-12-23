/* Original ES5 Klondike rules: draw one, unlimited redeals, moves inferred from the destination. */
(function (root) {
    'use strict';
    var STOCK = 0, WASTE = 1, FOUNDATION = 2, TABLEAU = 6, PILES = 13;
    var above = [STOCK,WASTE,WASTE,2,3,4,5], below = [0,1,3,4,5,6];
    function red(card) { return card.suit === 1 || card.suit === 2; }
    function fits(card,pile) {
        var top = pile[pile.length - 1];
        return top ? top.rank === card.rank + 1 && red(top) !== red(card) : card.rank === 13;
    }
    function Game(random) { this.random = random || Math.random; this.start(); }
    Game.prototype.start = function () {
        var deck = [], n, j, temporary, column;
        for (n = 0; n < 52; n += 1) { deck.push({rank:n % 13 + 1,suit:Math.floor(n / 13),up:false}); }
        for (n = deck.length - 1; n > 0; n -= 1) {
            j = Math.min(n, Math.floor(this.random() * (n + 1))); temporary = deck[n]; deck[n] = deck[j]; deck[j] = temporary;
        }
        this.piles = [];
        for (n = 0; n < PILES; n += 1) { this.piles.push([]); }
        for (column = 0; column < 7; column += 1) {
            for (n = 0; n <= column; n += 1) { this.piles[TABLEAU + column].push(deck.pop()); }
            this.piles[TABLEAU + column][column].up = true;
        }
        this.piles[STOCK] = deck;
        this.cursor = STOCK; this.selected = -1; this.moves = 0; this.elapsed = 0; this.started = false; this.state = 'playing';
    };
    Game.prototype.move = function (direction) {
        var cursor = this.cursor, top = cursor < TABLEAU;
        if (this.state !== 'playing') { return; }
        if (direction === 'left') { cursor = Math.max(top ? STOCK : TABLEAU,cursor - 1); }
        if (direction === 'right') { cursor = Math.min(top ? TABLEAU - 1 : PILES - 1,cursor + 1); }
        if (direction === 'up' && !top) { cursor = above[cursor - TABLEAU]; }
        if (direction === 'down' && top) { cursor = TABLEAU + below[cursor]; }
        this.cursor = cursor;
    };
    Game.prototype.settle = function () {
        var n;
        this.moves += 1; this.started = true; this.selected = -1;
        for (n = TABLEAU; n < PILES; n += 1) { if (this.piles[n].length && !this.piles[n][0].up) { return; } }
        // With every tableau card face up and single-card draws the rest always plays out.
        for (n = 0; n < PILES; n += 1) { this.piles[n] = []; }
        for (n = 0; n < 52; n += 1) { this.piles[FOUNDATION + Math.floor(n / 13)].push({rank:n % 13 + 1,suit:Math.floor(n / 13),up:true}); }
        this.state = 'won';
    };
    Game.prototype.draw = function () {
        var stock = this.piles[STOCK], waste = this.piles[WASTE], card;
        if (this.state !== 'playing' || (!stock.length && !waste.length)) { return false; }
        if (stock.length) { card = stock.pop(); card.up = true; waste.push(card); }
        else { while (waste.length) { card = waste.pop(); card.up = false; stock.push(card); } }
        this.settle(); return true;
    };
    Game.prototype.transfer = function (from,to) {
        var source = this.piles[from], card = source && source[source.length - 1], target, n, count = 0;
        if (this.state !== 'playing' || !card || from === to || (from !== WASTE && from < TABLEAU) || to < FOUNDATION || to >= PILES) { return false; }
        if (to < TABLEAU) {
            target = this.piles[FOUNDATION + card.suit];
            if (card.rank === target.length + 1) { count = 1; }
        } else {
            target = this.piles[to];
            for (n = source.length - 1; n >= (from === WASTE ? source.length - 1 : 0) && source[n].up; n -= 1) {
                if (fits(source[n],target)) { count = source.length - n; break; }
            }
        }
        if (!count) { return false; }
        Array.prototype.push.apply(target,source.splice(source.length - count,count));
        if (source.length) { source[source.length - 1].up = true; }
        this.settle(); return true;
    };
    Game.prototype.toFoundation = function () { return this.transfer(this.cursor,FOUNDATION); };
    Game.prototype.select = function () {
        var cursor = this.cursor;
        if (this.state !== 'playing') { return false; }
        if (cursor === STOCK) { return this.draw(); }
        if (this.selected === cursor) { this.selected = -1; return true; }
        if (this.selected >= 0 && this.transfer(this.selected,cursor)) { return true; }
        if ((cursor === WASTE || cursor >= TABLEAU) && this.piles[cursor].length) { this.selected = cursor; return true; }
        return false;
    };
    Game.prototype.tick = function (milliseconds) {
        if (this.state === 'playing' && this.started) { this.elapsed += Math.max(0,Math.min(milliseconds,1000)); }
    };
    root.SolitaireEngine = {Game:Game};
}(typeof window !== 'undefined' ? window : this));
